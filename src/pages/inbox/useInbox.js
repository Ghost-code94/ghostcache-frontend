import { useState, useEffect, useMemo, useRef, useContext, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { apiFetch } from '../../utils/api';
import { WebSocketContext } from '../../context/WebSocketContext';
import { AuthContext } from '../../context/AuthContext';
import { groupMessagesByPartner } from './utils/groupMessages';

// 🔐 E2EE
import { ensureMessagingKey, getUnlockedPrivateKey } from '../../crypto/e2eeKeys';
import { encryptForRecipient, decryptFromSender } from '../../crypto/e2ee';
// ⬇️ IndexedDB helpers for import/export
import { idbGet, idbSet } from '../../crypto/persist';

const E2EE_MODE = (process.env.REACT_APP_E2EE_MODE || 'auto').toLowerCase();
const PREFER_E2EE = E2EE_MODE !== 'off';
const REQUIRE_E2EE = E2EE_MODE === 'on';
const isEncryptedMsg = (m) => !!(m && m.ciphertext && m.nonce && m.senderEphemeralPubKey);

// ---- toast helpers (single container + toastId everywhere) ----
const T = (id) => ({ containerId: 'root-toaster', toastId: id });
const tSuccess = (id, msg) => toast.success(msg, T(id));
const tError   = (id, msg) => toast.error(msg, T(id));
const tInfo    = (id, msg) => toast.info(msg, T(id));

export function useInbox() {
  const [inboxMessages, setInboxMessages] = useState([]);
  const [sentMessages, setSentMessages] = useState([]);
  const [encryptedMerged, setEncryptedMerged] = useState([]);
  const [mergedMessages, setMergedMessages] = useState([]);

  const [selectedUser, setSelectedUser] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isKeyBusy, setIsKeyBusy] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [swipeOffsets, setSwipeOffsets] = useState({});

  const [selfE2EEReady, setSelfE2EEReady] = useState(false);
  const [myActiveKeyId, setMyActiveKeyId] = useState(null);

  const touchStartX = useRef(null);
  const navigate = useNavigate();
  const { user } = useContext(AuthContext);
  useContext(WebSocketContext);

  // --- helpers ---
  const fetchActiveKey = useCallback(async (userId) => {
    // Force fresh every time
    return apiFetch(`keys/${userId}?v=${Date.now()}`);
  }, []);

  // one-time status probe (no auto-gen; just detect status + my keyId)
  useEffect(() => {
    if (!PREFER_E2EE || !user?.id) return;
    (async () => {
      try {
        const k = await fetchActiveKey(user.id);
        setSelfE2EEReady(true);
        setMyActiveKeyId(k?.keyId || null);
      } catch {
        setSelfE2EEReady(false);
        setMyActiveKeyId(null);
      }
    })();
  }, [user?.id, fetchActiveKey]);

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [inboxData, sentData] = await Promise.all([
        apiFetch('messages/inbox'),
        apiFetch('messages/sent'),
      ]);
      setInboxMessages(inboxData.messages || []);
      setSentMessages(sentData.messages || []);
    } catch (error) {
      console.error('Error fetching messages:', error);
      if (error.status === 401) navigate('/login');
    } finally {
      setIsLoading(false);
    }
  }, [navigate]);

  useEffect(() => { fetchData(); }, [fetchData]);

  useEffect(() => {
    const combined = [
      ...inboxMessages.map((m) => ({ ...m, type: 'received' })),
      ...sentMessages.map((m) => ({ ...m, type: 'sent' })),
    ].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    setEncryptedMerged(combined);
  }, [inboxMessages, sentMessages]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (encryptedMerged.length === 0) {
        setMergedMessages([]);
        return;
      }
      const needsUnlock = PREFER_E2EE && encryptedMerged.some(isEncryptedMsg);
      let mySk = null;
      if (needsUnlock) {
        try {
          setIsDecrypting(true);
          mySk = await getUnlockedPrivateKey();
        } catch (e) {
          console.warn('E2EE unlock skipped:', e);
          setIsDecrypting(false);
        }
      }
      const out = await Promise.all(
        encryptedMerged.map(async (m) => {
          if (!isEncryptedMsg(m)) return m;
          // don't try to decrypt our own sent copies
          if (m.type === 'sent') return { ...m, content: '[Encrypted message • sent]' };

          // If the message was addressed to a different key than our active one, say so
          if (m.recipientKeyId && myActiveKeyId && m.recipientKeyId !== myActiveKeyId) {
            return { ...m, content: '[Encrypted to an old key — ask sender to refresh your key]' };
          }

          if (!mySk) return m;

          try {
            const content = await decryptFromSender({
              ciphertextB64: m.ciphertext,
              nonceB64: m.nonce,
              senderEphemeralPubKeyB64: m.senderEphemeralPubKey,
              myPrivateKeyRaw: mySk
            });
            return { ...m, content };
          } catch (e) {
            console.warn('Decrypt failed for message', m.id, e);
            return { ...m, content: '[Unable to decrypt]' };
          }
        })
      );
      if (!cancelled) {
        setMergedMessages(out);
        setIsDecrypting(false);
      }
    })();
    return () => { cancelled = true; };
  }, [encryptedMerged, myActiveKeyId]);

  const groupedMessages = useMemo(() => {
    if (!user) return [];
    return groupMessagesByPartner(mergedMessages, user);
  }, [mergedMessages, user]);

  const handleSelectUser = useCallback((group) => {
    setSelectedUser(group);
    setShowModal(true);
    setReplyText('');
  }, []);
  const closeModal = useCallback(() => {
    setShowModal(false);
    setSelectedUser(null);
    setReplyText('');
  }, []);

  const sendPlaintext = useCallback(async (recipientId, content) => {
    await apiFetch('messages/send', { method: 'POST', body: { recipientId, content } });
  }, []);

  const labelFor = (u) => u?.name || u?.email || `User ${u?.userId || ''}`;

  // --- Generate/publish key on demand (button) ---
  const handleGenerateKey = useCallback(async () => {
    if (!user?.id) { tError('gen-no-login', 'Please log in first.'); return; }
    if (isKeyBusy) return;
    setIsKeyBusy(true);
    try {
      await ensureMessagingKey(user);

      try {
        const k = await fetchActiveKey(user.id);
        setSelfE2EEReady(true);
        setMyActiveKeyId(k?.keyId || null);
      } catch {
        setSelfE2EEReady(true);
      }

      tSuccess('gen-success', 'E2EE enabled on this device.');
      await fetchData();
    } catch (e) {
      console.error('E2EE setup failed:', e);
      tError('gen-error', e?.message || 'E2EE setup failed.');
    } finally {
      setIsKeyBusy(false);
    }
  }, [user, isKeyBusy, fetchActiveKey, fetchData]);

  // --- E2EE send with stale-key auto-retry ---
  const sendE2EE = useCallback(async (recipientId, content) => {
    try { await ensureMessagingKey(user); } catch (_) {}

    let rec = await fetchActiveKey(recipientId);
    const doSend = async (target) => {
      const enc = await encryptForRecipient(content, target.publicKey);
      return apiFetch('messages/send', {
        method: 'POST',
        body: {
          recipientId,
          algo: enc.algo,
          nonce: enc.nonce,
          ciphertext: enc.ciphertext,
          recipientKeyId: target.keyId,
          senderKeyId: myActiveKeyId || null,
          senderEphemeralPubKey: enc.senderEphemeralPubKey
        }
      });
    };

    try {
      return await doSend(rec);
    } catch (err) {
      const msg = String(err?.message || '');
      const isStale = err?.status === 409 || /STALE_RECIPIENT_KEY/i.test(msg) || err?.data?.error === 'STALE_RECIPIENT_KEY';
      if (!isStale) throw err;

      const fresh = await fetchActiveKey(recipientId);
      if (fresh?.keyId === rec?.keyId) throw err;
      return doSend(fresh);
    }
  }, [fetchActiveKey, myActiveKeyId, user]);

  const handleReplySend = useCallback(async () => {
    if (!replyText.trim()) { tError('send-empty', 'Please enter a message.'); return; }
    if (replyText.length > 4000) { tError('send-too-long', 'Message too long (max 4000 characters).'); return; }

    setIsSending(true);
    try {
      const recipientId = selectedUser.userId;

      if (!PREFER_E2EE) {
        await sendPlaintext(recipientId, replyText);
        tSuccess('send-plain-ok', 'Message sent (plaintext).');
        setReplyText('');
        await fetchData();
        return;
      }

      try {
        await sendE2EE(recipientId, replyText);
        tSuccess('send-e2ee-ok', 'Message sent (E2EE).');
        setReplyText('');
        await fetchData();
      } catch (e) {
        if (!REQUIRE_E2EE) {
          await sendPlaintext(recipientId, replyText);
          tInfo('send-fallback', 'Message sent without encryption (recipient not E2EE-ready).');
          setReplyText('');
          await fetchData();
        } else {
          const who = labelFor(selectedUser);
          tError('send-e2ee-required', e?.message || `${who} hasn't enabled E2EE yet. Ask them to generate their E2EE key.`);
        }
      }
    } catch (error) {
      console.error('Error sending message:', error);
      tError('send-error', error.message || 'Failed to send message.');
    } finally {
      setIsSending(false);
    }
  }, [replyText, selectedUser, fetchData, sendPlaintext, sendE2EE]);

  const handleDeleteGroup = useCallback(async (group) => {
    const messageIds = group.messages.map((m) => m.id);
    try {
      await Promise.all(messageIds.map((id) => apiFetch(`messages/${id}`, { method: 'DELETE' })));
      tSuccess('conv-deleted', 'Conversation deleted!');
      await fetchData();
    } catch (error) {
      console.error('Failed to delete conversation:', error);
      tError('conv-delete-failed', 'Failed to delete conversation.');
    }
  }, [fetchData]);

  const handleTouchStart = useCallback((e, groupId) => {
    touchStartX.current = e.touches[0].clientX;
    setSwipeOffsets((prev) => ({ ...prev, [groupId]: 0 }));
  }, []);
  const handleTouchMove = useCallback((e, groupId) => {
    const currentX = e.touches[0].clientX;
    const diff = (touchStartX.current ?? currentX) - currentX;
    const offset = diff > 0 ? Math.min(diff, 150) : 0;
    setSwipeOffsets((prev) => ({ ...prev, [groupId]: offset }));
  }, []);
  const handleTouchEnd = useCallback((e, group) => {
    const groupId = group.userId;
    const offset = swipeOffsets[groupId] || 0;
    if (offset > 100 && window.confirm('Delete this conversation?')) {
      handleDeleteGroup(group);
    }
    setSwipeOffsets((prev) => ({ ...prev, [groupId]: 0 }));
  }, [swipeOffsets, handleDeleteGroup]);

  const handleDeleteClick = useCallback((e, group) => {
    e.stopPropagation();
    if (window.confirm('Delete this conversation?')) {
      handleDeleteGroup(group);
    }
  }, [handleDeleteGroup]);

  // -------------------------------
  // Cloud backup import/export
  // -------------------------------
  const handleExportBackup = useCallback(async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      if (!user?.id) { tError('export-no-login', 'Please log in first.'); return; }

      const [pub, sBox, sNonce, sSalt, wcBox, wcIv, wcSalt, wcIter] = await Promise.all([
        idbGet('e2ee:pub'),
        idbGet('e2ee:skpw:box'),
        idbGet('e2ee:skpw:nonce'),
        idbGet('e2ee:skpw:salt'),
        idbGet('e2ee:skpw2:box'),
        idbGet('e2ee:skpw2:iv'),
        idbGet('e2ee:skpw2:salt'),
        idbGet('e2ee:skpw2:iter'),
      ]);

      if (!pub) { tError('export-no-pub', 'No public key found on this device. Generate keys first.'); return; }

      const payload = {
        version: 1,
        createdAt: new Date().toISOString(),
        pub,
      };
      if (sBox && sNonce && sSalt) payload.sodium = { box: sBox, nonce: sNonce, salt: sSalt };
      if (wcBox && wcIv && wcSalt && wcIter) payload.wc = { box: wcBox, iv: wcIv, salt: wcSalt, iter: Number(wcIter) || 310000 };

      if (!payload.sodium && !payload.wc) {
        tError('export-no-priv', 'No encrypted private key found. Unlock or generate a key first.');
        return;
      }

      await apiFetch('e2ee/backup', { method: 'PUT', body: payload });
      tSuccess('export-ok', 'Encrypted key backup uploaded to cloud.');
    } catch (err) {
      console.error('Export backup failed:', err);
      tError('export-err', err?.message || 'Failed to export backup.');
    } finally {
      setIsExporting(false);
    }
  }, [user, isExporting]);

  const handleImportBackup = useCallback(async () => {
    if (isImporting) return;
    setIsImporting(true);
    try {
      if (!user?.id) { tError('import-no-login', 'Please log in first.'); return; }

      const data = await apiFetch('e2ee/backup', { method: 'GET' }); // server returns the JSON blob

      if (!data || typeof data !== 'object' || !data.pub) {
        tError('import-bad-format', 'Invalid backup format.');
        return;
      }

      await idbSet('e2ee:pub', data.pub);
      if (data.sodium) {
        await Promise.all([
          idbSet('e2ee:skpw:box',   data.sodium.box),
          idbSet('e2ee:skpw:nonce', data.sodium.nonce),
          idbSet('e2ee:skpw:salt',  data.sodium.salt),
        ]);
      }
      if (data.wc) {
        await Promise.all([
          idbSet('e2ee:skpw2:box',  data.wc.box),
          idbSet('e2ee:skpw2:iv',   data.wc.iv),
          idbSet('e2ee:skpw2:salt', data.wc.salt),
          idbSet('e2ee:skpw2:iter', String(data.wc.iter ?? 310000)),
        ]);
      }

      tSuccess('import-ok', 'Encrypted key backup restored on this device.');

      // Refresh keyId indicator (best-effort)
      try {
        const k = await fetchActiveKey(user.id);
        setSelfE2EEReady(true);
        setMyActiveKeyId(k?.keyId || null);
      } catch { /* ignore */ }
    } catch (err) {
      if (err?.status === 404) {
        tInfo('import-404', 'No cloud backup found for this account.');
      } else {
        console.error('Import backup failed:', err);
        tError('import-err', err?.message || 'Failed to import backup.');
      }
    } finally {
      setIsImporting(false);
    }
  }, [user, fetchActiveKey, isImporting]);

  return {
    groupedMessages,
    isLoading: isLoading || isDecrypting,
    showModal,
    selectedUser,
    replyText,
    isSending,
    isKeyBusy,
    swipeOffsets,
    selfE2EEReady,
    setReplyText,
    handleSelectUser,
    closeModal,
    handleReplySend,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    handleDeleteClick,
    // 🔘 expose generator
    handleGenerateKey,
    // 🌩️ cloud backup actions
    handleExportBackup,
    handleImportBackup,
    // states (optional to wire buttons)
    isDecrypting,
    isImporting,
    isExporting,
  };
}
