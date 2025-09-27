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

const E2EE_MODE = (process.env.REACT_APP_E2EE_MODE || 'auto').toLowerCase();
const PREFER_E2EE = E2EE_MODE !== 'off';
const REQUIRE_E2EE = E2EE_MODE === 'on';
const isEncryptedMsg = (m) => !!(m && m.ciphertext && m.nonce && m.senderEphemeralPubKey);

// localStorage keys used by your wrappers
const LSK = { BOX: 'e2ee:skpw:box', NONCE: 'e2ee:skpw:nonce', SALT: 'e2ee:skpw:salt' };           // libsodium secretbox
const LSK2 = { BOX: 'e2ee:skpw2:box', IV: 'e2ee:skpw2:iv', SALT: 'e2ee:skpw2:salt', ITER: 'e2ee:skpw2:iter' }; // WebCrypto AES-GCM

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
  const [isKeyBusy, setIsKeyBusy] = useState(false); // button busy
  const [swipeOffsets, setSwipeOffsets] = useState({});

  const [selfE2EEReady, setSelfE2EEReady] = useState(false);
  const [myActiveKeyId, setMyActiveKeyId] = useState(null);
  const [hasWrappedKey, setHasWrappedKey] = useState(false); // NEW: for Import/Export UI

  const touchStartX = useRef(null);
  const navigate = useNavigate();
  const { user } = useContext(AuthContext);
  useContext(WebSocketContext);

  // --- helpers ---
  const fetchActiveKey = useCallback(async (userId) => {
    // Force fresh every time
    return apiFetch(`keys/${userId}?v=${Date.now()}`);
  }, []);

  const recomputeHasWrapped = useCallback(() => {
    const sodiumHas = !!(localStorage.getItem(LSK.BOX) && localStorage.getItem(LSK.NONCE) && localStorage.getItem(LSK.SALT));
    const wcHas     = !!(localStorage.getItem(LSK2.BOX) && localStorage.getItem(LSK2.IV) && localStorage.getItem(LSK2.SALT) && localStorage.getItem(LSK2.ITER));
    setHasWrappedKey(sodiumHas || wcHas);
  }, []);

  useEffect(() => { recomputeHasWrapped(); }, [recomputeHasWrapped]);

  // one-time status probe (detect status + my keyId)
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

  // Auto-decrypt pass on load/refresh (may be blocked on iOS without gesture)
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

  // Generate/publish key on demand (button)
  const handleGenerateKey = useCallback(async () => {
    if (!user?.id) {
      toast.error('Please log in first.', { containerId: 'root-toaster' });
      return;
    }
    if (isKeyBusy) return;
    setIsKeyBusy(true);
    try {
      // Creates/stores local keypair and publishes public key
      await ensureMessagingKey(user);

      // Ask browser for persistent storage (best-effort; Safari may ignore)
      try {
        if (navigator.storage?.persist) {
          await navigator.storage.persist();
        }
      } catch (_) {}

      // Verify it’s visible on the server and remember keyId
      try {
        const k = await fetchActiveKey(user.id);
        setSelfE2EEReady(true);
        setMyActiveKeyId(k?.keyId || null);
      } catch {
        // If publish takes a moment, we still flag ready locally
        setSelfE2EEReady(true);
      }

      recomputeHasWrapped();
      toast.success('E2EE enabled on this device.', { containerId: 'root-toaster' });
      await fetchData(); // refresh lists so “encrypted” blobs render consistently
    } catch (e) {
      console.error('E2EE setup failed:', e);
      const msg = e?.message || 'E2EE setup failed.';
      toast.error(msg, { containerId: 'root-toaster' });
    } finally {
      setIsKeyBusy(false);
    }
  }, [user, isKeyBusy, fetchActiveKey, fetchData, recomputeHasWrapped]);

  // E2EE send with stale-key auto-retry
  const sendE2EE = useCallback(async (recipientId, content) => {
    try { await ensureMessagingKey(user); } catch (_) {}

    // 1) get freshest recipient key
    let rec = await fetchActiveKey(recipientId);

    // 2) encrypt + send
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

      // 3) refresh key and retry once
      const fresh = await fetchActiveKey(recipientId);
      if (fresh?.keyId === rec?.keyId) {
        throw err;
      }
      return doSend(fresh);
    }
  }, [fetchActiveKey, myActiveKeyId, user]);

  const handleReplySend = useCallback(async () => {
    if (!replyText.trim()) {
      toast.error('Please enter a message.', { containerId: 'root-toaster' });
      return;
    }
    if (replyText.length > 4000) {
      toast.error('Message too long (max 4000 characters).', { containerId: 'root-toaster' });
      return;
    }

    setIsSending(true);
    try {
      const recipientId = selectedUser.userId;

      if (!PREFER_E2EE) {
        await sendPlaintext(recipientId, replyText);
        toast.success('Message sent (plaintext).', { containerId: 'root-toaster' });
        setReplyText('');
        await fetchData();
        return;
      }

      try {
        await sendE2EE(recipientId, replyText);
        toast.success('Message sent (E2EE).', { containerId: 'root-toaster' });
        setReplyText('');
        await fetchData();
      } catch (e) {
        if (!REQUIRE_E2EE) {
          await sendPlaintext(recipientId, replyText);
          toast.info('Message sent without encryption (recipient not E2EE-ready).', { containerId: 'root-toaster' });
          setReplyText('');
          await fetchData();
        } else {
          const who = labelFor(selectedUser);
          toast.error(e?.message || `${who} hasn't enabled E2EE yet. Ask them to generate their E2EE key.`, { containerId: 'root-toaster' });
        }
      }

    } catch (error) {
      console.error('Error sending message:', error);
      toast.error(error.message || 'Failed to send message.', { containerId: 'root-toaster' });
    } finally {
      setIsSending(false);
    }
  }, [replyText, selectedUser, fetchData, sendPlaintext, sendE2EE]);

  const handleDeleteGroup = useCallback(async (group) => {
    const messageIds = group.messages.map((m) => m.id);
    try {
      await Promise.all(messageIds.map((id) => apiFetch(`messages/${id}`, { method: 'DELETE' })));
      toast.success('Conversation deleted!', { containerId: 'root-toaster' });
      await fetchData();
    } catch (error) {
      console.error('Failed to delete conversation:', error);
      toast.error('Failed to delete conversation.', { containerId: 'root-toaster' });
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

  // === NEW: Backup/export & import of the wrapped private key ===
  const exportWrappedKeyJSON = useCallback(() => {
    const sodiumHas = localStorage.getItem(LSK.BOX) && localStorage.getItem(LSK.NONCE) && localStorage.getItem(LSK.SALT);
    if (sodiumHas) {
      return JSON.stringify({
        fmt: 'sodium-secretbox',
        box: localStorage.getItem(LSK.BOX),
        nonce: localStorage.getItem(LSK.NONCE),
        salt: localStorage.getItem(LSK.SALT),
        note: 'Keep this safe. Still requires your passphrase to unlock.'
      });
    }
    const wcHas = localStorage.getItem(LSK2.BOX) && localStorage.getItem(LSK2.IV) && localStorage.getItem(LSK2.SALT) && localStorage.getItem(LSK2.ITER);
    if (wcHas) {
      return JSON.stringify({
        fmt: 'webcrypto-aesgcm',
        box: localStorage.getItem(LSK2.BOX),
        iv: localStorage.getItem(LSK2.IV),
        salt: localStorage.getItem(LSK2.SALT),
        iter: localStorage.getItem(LSK2.ITER),
        note: 'Keep this safe. Still requires your passphrase to unlock.'
      });
    }
    throw new Error('NO_STORED_KEY');
  }, []);

  const importWrappedKeyJSON = useCallback((jsonOrObj) => {
    let obj = jsonOrObj;
    if (typeof jsonOrObj === 'string') {
      obj = JSON.parse(jsonOrObj);
    }
    if (obj?.fmt === 'sodium-secretbox') {
      if (!obj.box || !obj.nonce || !obj.salt) throw new Error('Invalid sodium backup');
      localStorage.setItem(LSK.BOX,   obj.box);
      localStorage.setItem(LSK.NONCE, obj.nonce);
      localStorage.setItem(LSK.SALT,  obj.salt);
      // If any WebCrypto fallback leftovers exist, don’t remove them; they’re harmless.
      return true;
    }
    if (obj?.fmt === 'webcrypto-aesgcm') {
      if (!obj.box || !obj.iv || !obj.salt || !obj.iter) throw new Error('Invalid webcrypto backup');
      localStorage.setItem(LSK2.BOX,  obj.box);
      localStorage.setItem(LSK2.IV,   obj.iv);
      localStorage.setItem(LSK2.SALT, obj.salt);
      localStorage.setItem(LSK2.ITER, String(obj.iter));
      return true;
    }
    throw new Error('Unsupported backup format');
  }, []);

  const handleExportKey = useCallback(async () => {
    try {
      const json = exportWrappedKeyJSON();
      // Try clipboard first, fall back to prompt
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(json);
        toast.success('E2EE key backup JSON copied to clipboard.', { containerId: 'root-toaster' });
      } else {
        window.prompt('Copy your E2EE key backup JSON:', json);
      }
    } catch (e) {
      if (String(e?.message).includes('NO_STORED_KEY')) {
        toast.error('No E2EE key stored on this device to export.', { containerId: 'root-toaster' });
      } else {
        toast.error('Failed to export key.', { containerId: 'root-toaster' });
      }
    }
  }, [exportWrappedKeyJSON]);

  const handleImportKey = useCallback(async () => {
    const pasted = window.prompt('Paste your E2EE key backup JSON');
    if (!pasted) return;
    try {
      importWrappedKeyJSON(pasted);
      recomputeHasWrapped();
      toast.success('E2EE key imported to this device.', { containerId: 'root-toaster' });
    } catch (e) {
      toast.error(e?.message || 'Invalid backup JSON.', { containerId: 'root-toaster' });
    }
  }, [importWrappedKeyJSON, recomputeHasWrapped]);

  // ⛏️ Manual decrypt for the currently opened conversation (button in modal)
  const handleManualDecrypt = useCallback(async () => {
    if (!selectedUser) return;
    try {
      setIsDecrypting(true);

      let mySk = null;
      try {
        // Prompt for passphrase (libsodium path first, WebCrypto fallback)
        mySk = await getUnlockedPrivateKey();
      } catch (e) {
        const msg = String(e?.message || e);
        if (/NO_STORED_KEY/i.test(msg)) {
          // Offer import-or-generate flow
          const doImport = window.confirm(
            'No stored E2EE key on this device. Click OK to import a backup.\nClick Cancel to generate a NEW key (old messages will remain unreadable).'
          );
          if (doImport) {
            const pasted = window.prompt('Paste your E2EE key backup JSON');
            if (pasted) {
              try {
                importWrappedKeyJSON(pasted);
                recomputeHasWrapped();
                // try unlock again after importing
                mySk = await getUnlockedPrivateKey();
                toast.success('Key imported. Decrypting…', { containerId: 'root-toaster' });
              } catch (impErr) {
                toast.error(impErr?.message || 'Import failed.', { containerId: 'root-toaster' });
                setIsDecrypting(false);
                return;
              }
            } else {
              setIsDecrypting(false);
              return;
            }
          } else {
            try {
              await ensureMessagingKey(user);
              recomputeHasWrapped();
              toast.info('Generated a new E2EE key. You cannot decrypt older messages encrypted to your previous key.', { containerId: 'root-toaster' });
              setIsDecrypting(false);
              return;
            } catch (genErr) {
              toast.error(genErr?.message || 'Failed to generate new key.', { containerId: 'root-toaster' });
              setIsDecrypting(false);
              return;
            }
          }
        } else {
          throw e; // some other error
        }
      }

      const belongsToSelected = (m) =>
        m.senderId === selectedUser.userId || m.receiverId === selectedUser.userId;

      // Re-decrypt only messages in the open conversation
      const out = await Promise.all(
        mergedMessages.map(async (m) => {
          if (!belongsToSelected(m)) return m;
          if (!isEncryptedMsg(m)) return m;
          if (m.type === 'sent') return { ...m, content: '[Encrypted message • sent]' };

          if (m.recipientKeyId && myActiveKeyId && m.recipientKeyId !== myActiveKeyId) {
            return { ...m, content: '[Encrypted to an old key — ask sender to refresh your key]' };
          }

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

      // Update lists
      setMergedMessages(out);

      // Ensure the open modal gets the refreshed (decrypted) messages immediately
      if (user) {
        const updatedGroups = groupMessagesByPartner(out, user);
        const updated = updatedGroups.find(g => g.userId === selectedUser.userId);
        if (updated) setSelectedUser(updated);
      }

      toast.success('Conversation decrypted.', { containerId: 'root-toaster' });
    } catch (e) {
      if (!/NO_STORED_KEY/i.test(String(e?.message || e))) {
        toast.error(e?.message || 'Failed to decrypt.', { containerId: 'root-toaster' });
      }
    } finally {
      setIsDecrypting(false);
    }
  }, [selectedUser, mergedMessages, myActiveKeyId, user, importWrappedKeyJSON, recomputeHasWrapped]);

  return {
    groupedMessages,
    // keep existing behavior (page spinner during decrypt)
    isLoading: isLoading || isDecrypting,
    showModal,
    selectedUser,
    replyText,
    isSending,
    isKeyBusy,
    swipeOffsets,
    selfE2EEReady,
    hasWrappedKey, // NEW
    setReplyText,
    handleSelectUser,
    closeModal,
    handleReplySend,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    handleDeleteClick,
    // expose generator
    handleGenerateKey,
    // NEW: backup/restore + manual decrypt
    handleExportKey,
    handleImportKey,
    handleManualDecrypt,
    // expose state so button can show 'Decrypting…'
    isDecrypting,
  };
}
