import { useState, useEffect, useMemo, useRef, useContext, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { apiFetch } from '../../utils/api';
import { WebSocketContext } from '../../context/WebSocketContext';
import { AuthContext } from '../../context/AuthContext';
import { groupMessagesByPartner } from './utils/groupMessages';
import { ASK_AI_MODEL_DEFAULT, askAi } from '../../features/askAi/api/askAiApi';

// 🔐 E2EE
import { ensureMessagingKey, getUnlockedPrivateKey } from '../../crypto/e2eeKeys';
import { encryptForRecipient, decryptFromSender } from '../../crypto/e2ee';
// ⬇️ IndexedDB helpers for import/export
import { idbGet, idbSet } from '../../crypto/persist';
import { notify } from '../../ui/toast';

const E2EE_MODE = (import.meta.env.REACT_APP_E2EE_MODE || 'auto').toLowerCase();
const PREFER_E2EE = E2EE_MODE !== 'off';
const REQUIRE_E2EE = E2EE_MODE === 'on';
const isEncryptedMsg = (m) => !!(m && m.ciphertext && m.nonce && m.senderEphemeralPubKey);
const AI_CHAT_ID = '__ask_ai__';
const AI_CHAT_NAME = 'GhostCache AI';
const AI_CHAT_STORAGE_KEY = 'gc:inbox:ask-ai-thread:v1';

function makeThreadMessage({ id, type, content, timestamp }) {
  return { id, type, content, timestamp };
}

function loadAskAiThread() {
  try {
    const raw = localStorage.getItem(AI_CHAT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function useInbox() {
  const [inboxMessages, setInboxMessages] = useState([]);
  const [sentMessages, setSentMessages] = useState([]);
  const [encryptedMerged, setEncryptedMerged] = useState([]);
  const [mergedMessages, setMergedMessages] = useState([]);

  const [selectedUser, setSelectedUser] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [aiModel, setAiModel] = useState(ASK_AI_MODEL_DEFAULT);
  const [isLoading, setIsLoading] = useState(true);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isKeyBusy, setIsKeyBusy] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [swipeOffsets, setSwipeOffsets] = useState({});
  const [aiMessages, setAiMessages] = useState(() => {
    const existing = loadAskAiThread();
    if (existing.length) return existing;
    return [
      makeThreadMessage({
        id: 'ai-welcome',
        type: 'received',
        content: 'Ask me anything. GhostCache AI will respond here.',
        timestamp: new Date().toISOString(),
      }),
    ];
  });

  const [selfE2EEReady, setSelfE2EEReady] = useState(false);
  const [myActiveKeyId, setMyActiveKeyId] = useState(null);

  const touchStartX = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useContext(AuthContext);
  useContext(WebSocketContext);

  useEffect(() => {
    try {
      localStorage.setItem(AI_CHAT_STORAGE_KEY, JSON.stringify(aiMessages));
    } catch {
      // ignore storage write failures
    }
  }, [aiMessages]);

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
    if (encryptedMerged.length === 0) {
      setMergedMessages([]);
      return;
    }
    const out = encryptedMerged.map((m) => {
      if (!isEncryptedMsg(m)) return m;
      if (m.type === 'sent') return { ...m, content: '[Encrypted message • sent]' };
      if (m.recipientKeyId && myActiveKeyId && m.recipientKeyId !== myActiveKeyId) {
        return { ...m, content: '[Encrypted to an old key — ask sender to refresh your key]' };
      }
      return { ...m, content: '[Encrypted message]' };
    });
    setMergedMessages(out);
  }, [encryptedMerged, myActiveKeyId]);

  const groupedMessages = useMemo(() => {
    if (!user) return [];
    const grouped = groupMessagesByPartner(mergedMessages, user).filter(
      (g) => String(g.userId) !== AI_CHAT_ID
    );
    const aiGroup = {
      userId: AI_CHAT_ID,
      avatarUrl: null,
      username: AI_CHAT_NAME,
      isAi: true,
      messages: [...aiMessages].sort(
        (a, b) => new Date(a.timestamp) - new Date(b.timestamp)
      ),
    };
    return [aiGroup, ...grouped].sort(
      (a, b) =>
        new Date(b.messages[b.messages.length - 1]?.timestamp || 0) -
        new Date(a.messages[a.messages.length - 1]?.timestamp || 0)
    );
  }, [mergedMessages, user, aiMessages]);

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

  useEffect(() => {
    if (!showModal) return;
    setSelectedUser((prev) => {
      if (!prev) return prev;
      const fresh = groupedMessages.find((g) => g.userId === prev.userId);
      if (!fresh) return prev;
      const prevSig = prev.messages.map((m) => `${m.id}:${m.content}`).join('|');
      const freshSig = fresh.messages.map((m) => `${m.id}:${m.content}`).join('|');
      return prevSig === freshSig ? prev : fresh;
    });
  }, [groupedMessages, showModal]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const openAiChat = params.get('chat') === 'ai';
    if (!openAiChat || showModal) return;
    const aiGroup = groupedMessages.find((g) => g.isAi);
    if (aiGroup) {
      setSelectedUser(aiGroup);
      setShowModal(true);
      setReplyText('');
    }
  }, [location.search, groupedMessages, showModal]);

  const hasEncryptedInSelected = useMemo(() => {
    if (!selectedUser) return false;
    return selectedUser.messages.some((m) => isEncryptedMsg(m) && m.type === 'received');
  }, [selectedUser]);

  const handleDecryptSelected = useCallback(async () => {
    if (!selectedUser) return;
    if (!PREFER_E2EE) {
      notify.info('decrypt-disabled', 'E2EE is disabled in this environment.');
      return;
    }
    setIsDecrypting(true);
    try {
      const mySk = await getUnlockedPrivateKey();
      const targetIds = new Set(selectedUser.messages.map((m) => m.id));
      const decryptedById = {};

      await Promise.all(
        encryptedMerged.map(async (m) => {
          if (!targetIds.has(m.id)) return;
          if (!isEncryptedMsg(m) || m.type === 'sent') return;

          if (m.recipientKeyId && myActiveKeyId && m.recipientKeyId !== myActiveKeyId) {
            decryptedById[m.id] = '[Encrypted to an old key — ask sender to refresh your key]';
            return;
          }

          try {
            const content = await decryptFromSender({
              ciphertextB64: m.ciphertext,
              nonceB64: m.nonce,
              senderEphemeralPubKeyB64: m.senderEphemeralPubKey,
              myPrivateKeyRaw: mySk,
            });
            decryptedById[m.id] = content;
          } catch (e) {
            console.warn('Decrypt failed for message', m.id, e);
            decryptedById[m.id] = '[Unable to decrypt]';
          }
        })
      );

      setMergedMessages((prev) =>
        prev.map((m) => (
          Object.prototype.hasOwnProperty.call(decryptedById, m.id)
            ? { ...m, content: decryptedById[m.id] }
            : m
        ))
      );
      notify.success('decrypt-ok', 'Conversation decrypted.');
    } catch (e) {
      notify.error('decrypt-failed', e?.message || 'Failed to decrypt conversation.');
    } finally {
      setIsDecrypting(false);
    }
  }, [selectedUser, encryptedMerged, myActiveKeyId]);

  const sendPlaintext = useCallback(async (recipientId, content) => {
    await apiFetch('messages/send', { method: 'POST', body: { recipientId, content } });
  }, []);

  const sendAskAiQuery = useCallback(async (question) => {
    const now = Date.now();
    const sent = makeThreadMessage({
      id: `ai-sent-${now}`,
      type: 'sent',
      content: question,
      timestamp: new Date(now).toISOString(),
    });
    setAiMessages((prev) => [...prev, sent]);

    try {
      const response = await askAi(question, { model: aiModel });
      const reply =
        (typeof response?.message === 'string' && response.message.trim()) ||
        (typeof response === 'string' && response.trim()) ||
        'No answer received.';

      const received = makeThreadMessage({
        id: `ai-recv-${Date.now()}`,
        type: 'received',
        content: reply,
        timestamp: new Date().toISOString(),
      });
      setAiMessages((prev) => [...prev, received]);
    } catch (error) {
      const received = makeThreadMessage({
        id: `ai-err-${Date.now()}`,
        type: 'received',
        content: error?.message || 'AI request failed.',
        timestamp: new Date().toISOString(),
      });
      setAiMessages((prev) => [...prev, received]);
      throw error;
    }
  }, [aiModel]);

  const labelFor = (u) => u?.username || u?.name || `User ${u?.userId || ''}`;

  // --- Generate/publish key on demand (button) ---
  const handleGenerateKey = useCallback(async () => {
    if (!user?.id) { notify.error('gen-no-login', 'Please log in first.'); return; }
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

      notify.success('gen-success', 'E2EE enabled on this device.');
      await fetchData();
    } catch (e) {
      console.error('E2EE setup failed:', e);
      notify.error('gen-error', e?.message || 'E2EE setup failed.');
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
    if (!replyText.trim()) { notify.error('send-empty', 'Please enter a message.'); return; }
    if (replyText.length > 4000) { notify.error('send-too-long', 'Message too long (max 4000 characters).'); return; }

    setIsSending(true);
    try {
      if (selectedUser?.isAi) {
        await sendAskAiQuery(replyText.trim());
        setReplyText('');
        return;
      }

      const recipientId = selectedUser.userId;

      if (!PREFER_E2EE) {
        await sendPlaintext(recipientId, replyText);
        notify.success('send-plain-ok', 'Message sent (plaintext).');
        setReplyText('');
        await fetchData();
        return;
      }

      try {
        await sendE2EE(recipientId, replyText);
        notify.success('send-e2ee-ok', 'Message sent (E2EE).');
        setReplyText('');
        await fetchData();
      } catch (e) {
        if (!REQUIRE_E2EE) {
          await sendPlaintext(recipientId, replyText);
          notify.info('send-fallback', 'Message sent without encryption (recipient not E2EE-ready).');
          setReplyText('');
          await fetchData();
        } else {
          const who = labelFor(selectedUser);
          notify.error('send-e2ee-required', e?.message || `${who} hasn't enabled E2EE yet. Ask them to generate their E2EE key.`);
        }
      }
    } catch (error) {
      console.error('Error sending message:', error);
      notify.error('send-error', error.message || 'Failed to send message.');
    } finally {
      setIsSending(false);
    }
  }, [replyText, selectedUser, fetchData, sendPlaintext, sendE2EE, sendAskAiQuery]);

  const handleDeleteGroup = useCallback(async (group) => {
    if (group?.isAi || String(group?.userId) === AI_CHAT_ID) {
      notify.info('conv-askai-locked', 'GhostCache AI chat cannot be deleted.');
      return;
    }
    const messageIds = group.messages.map((m) => m.id);
    try {
      await Promise.all(messageIds.map((id) => apiFetch(`messages/${id}`, { method: 'DELETE' })));
      notify.success('conv-deleted', 'Conversation deleted!');
      await fetchData();
    } catch (error) {
      console.error('Failed to delete conversation:', error);
      notify.error('conv-delete-failed', 'Failed to delete conversation.');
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
    const canDelete = !(group?.isAi || String(group?.userId) === AI_CHAT_ID);
    if (canDelete && offset > 100 && window.confirm('Delete this conversation?')) {
      handleDeleteGroup(group);
    }
    setSwipeOffsets((prev) => ({ ...prev, [groupId]: 0 }));
  }, [swipeOffsets, handleDeleteGroup]);

  const handleDeleteClick = useCallback((e, group) => {
    e.stopPropagation();
    if (group?.isAi || String(group?.userId) === AI_CHAT_ID) {
      notify.info('conv-askai-locked-btn', 'GhostCache AI chat cannot be deleted.');
      return;
    }
    if (window.confirm('Delete this conversation?')) {
      handleDeleteGroup(group);
    }
  }, [handleDeleteGroup]);

  const canDeleteGroup = useCallback(
    (group) => !(group?.isAi || String(group?.userId) === AI_CHAT_ID),
    []
  );

  // -------------------------------
  // Cloud backup import/export
  // -------------------------------
  const handleExportBackup = useCallback(async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      if (!user?.id) { notify.error('export-no-login', 'Please log in first.'); return; }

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

      if (!pub) { notify.error('export-no-pub', 'No public key found on this device. Generate keys first.'); return; }

      const payload = {
        version: 1,
        createdAt: new Date().toISOString(),
        pub,
      };
      if (sBox && sNonce && sSalt) payload.sodium = { box: sBox, nonce: sNonce, salt: sSalt };
      if (wcBox && wcIv && wcSalt && wcIter) payload.wc = { box: wcBox, iv: wcIv, salt: wcSalt, iter: Number(wcIter) || 310000 };

      if (!payload.sodium && !payload.wc) {
        notify.error('export-no-priv', 'No encrypted private key found. Unlock or generate a key first.');
        return;
      }

      await apiFetch('e2ee/backup', { method: 'PUT', body: payload });
      notify.success('export-ok', 'Encrypted key backup uploaded to cloud.');
    } catch (err) {
      console.error('Export backup failed:', err);
    } finally {
      setIsExporting(false);
    }
  }, [user, isExporting]);

  const handleImportBackup = useCallback(async () => {
    if (isImporting) return;
    setIsImporting(true);
    try {
      if (!user?.id) { notify.error('import-no-login', 'Please log in first.'); return; }

      const data = await apiFetch('e2ee/backup', { method: 'GET' }); // server returns the JSON blob

      if (!data || typeof data !== 'object' || !data.pub) {
        notify.error('import-bad-format', 'Invalid backup format.');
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

      notify.success('import-ok', 'Encrypted key backup restored on this device.');

      // Refresh keyId indicator (best-effort)
      try {
        const k = await fetchActiveKey(user.id);
        setSelfE2EEReady(true);
        setMyActiveKeyId(k?.keyId || null);
      } catch { /* ignore */ }
    } catch (err) {
      if (err?.status === 404) {
        notify.info('import-404', 'No cloud backup found for this account.');
      } else {
        console.error('Import backup failed:', err);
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
    aiModel,
    isSending,
    isKeyBusy,
    swipeOffsets,
    selfE2EEReady,
    hasEncryptedInSelected,
    setReplyText,
    setAiModel,
    handleSelectUser,
    closeModal,
    handleReplySend,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    handleDeleteClick,
    canDeleteGroup,
    // 🔘 expose generator
    handleGenerateKey,
    // 🌩️ cloud backup actions
    handleExportBackup,
    handleImportBackup,
    handleDecryptSelected,
    // states (optional to wire buttons)
    isDecrypting,
    isImporting,
    isExporting,
  };
}
