import { useState, useEffect, useMemo, useRef, useContext, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { apiFetch } from '../../utils/api';
import { WebSocketContext } from '../../context/WebSocketContext';
import { AuthContext } from '../../context/AuthContext';
import { groupMessagesByPartner } from './utils/groupMessages';

// 🔐 E2EE imports
import { ensureMessagingKey, getUnlockedPrivateKey } from '../../crypto/e2eeKeys';
import { encryptForRecipient, decryptFromSender } from '../../crypto/e2ee';

const E2EE_MODE = (process.env.REACT_APP_E2EE_MODE || 'auto').toLowerCase();
const PREFER_E2EE = E2EE_MODE !== 'off';
const REQUIRE_E2EE = E2EE_MODE === 'on';
const isEncryptedMsg = (m) => !!(m && m.ciphertext && m.nonce && m.senderEphemeralPubKey);

// --- Helpers to make Base64 robust (std/url-safe, with/without padding)
function normalizeB64(s) {
  if (!s || typeof s !== 'string') return s;
  let t = s.replace(/-/g, '+').replace(/_/g, '/');
  const pad = t.length % 4;
  if (pad === 2) t += '==';
  else if (pad === 3) t += '=';
  return t;
}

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
  const [swipeOffsets, setSwipeOffsets] = useState({});

  // Manual E2EE controls/status
  const [selfE2EEReady, setSelfE2EEReady] = useState(false);
  const [isGeneratingKey, setIsGeneratingKey] = useState(false);

  const touchStartX = useRef(null);
  const navigate = useNavigate();
  const { user } = useContext(AuthContext);
  useContext(WebSocketContext);

  // Passive status probe ONLY — no auto-generation
  useEffect(() => {
    if (!PREFER_E2EE || !user?.id) return;
    (async () => {
      try {
        await apiFetch(`keys/${user.id}`);
        setSelfE2EEReady(true);
      } catch {
        setSelfE2EEReady(false);
      }
    })();
  }, [user?.id]);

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

      // If any encrypted message we could decrypt exists, unlock our key once
      const needsUnlock = PREFER_E2EE && encryptedMerged.some((m) => isEncryptedMsg(m) && m.type !== 'sent');
      let mySk = null;
      if (needsUnlock) {
        try {
          setIsDecrypting(true);
          mySk = await getUnlockedPrivateKey();
        } catch (e) {
          // Don’t mark messages as “unable to decrypt” just because we didn’t unlock.
          console.warn('E2EE unlock skipped or cancelled:', e);
          setIsDecrypting(false);
        }
      }

      const out = await Promise.all(
        encryptedMerged.map(async (m) => {
          if (!isEncryptedMsg(m)) return m;

          // 1) Do NOT try to decrypt our own sent E2EE messages.
          if (m.type === 'sent') {
            // (Optional) You could stash a local echo to show the exact plaintext,
            // but by default show a friendly placeholder:
            return { ...m, content: '[Encrypted message • sent]' };
          }

          // 2) Received E2EE: decrypt only if we have our private key unlocked.
          if (!mySk) {
            // Leave content null; UI can show a subtle “locked” indicator instead of an error.
            return m;
          }

          try {
            const content = await decryptFromSender({
              ciphertextB64: normalizeB64(m.ciphertext),
              nonceB64: normalizeB64(m.nonce),
              senderEphemeralPubKeyB64: normalizeB64(m.senderEphemeralPubKey),
              myPrivateKeyRaw: mySk
            });
            return { ...m, content };
          } catch (e) {
            console.warn('Decrypt failed for message', m.id, e);
            // True failure (bad bytes, wrong key, corrupted) → show explicit fallback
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
  }, [encryptedMerged]);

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

  const generateE2EEKey = useCallback(async () => {
    if (!user) return;
    setIsGeneratingKey(true);
    try {
      await ensureMessagingKey(user); // generates & publishes if missing
      try {
        await apiFetch(`keys/${user.id}`);
        setSelfE2EEReady(true);
      } catch {
        setSelfE2EEReady(false);
      }
      toast.success('E2EE key generated and published for this device.', { containerId: 'root-toaster' });
      await fetchData();
    } catch (e) {
      console.error('E2EE generation failed:', e);
      toast.error(e?.message || 'Failed to generate E2EE key.', { containerId: 'root-toaster' });
    } finally {
      setIsGeneratingKey(false);
    }
  }, [user, fetchData]);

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

      if (REQUIRE_E2EE) {
        try { await apiFetch(`keys/${user.id}`); }
        catch {
          toast.error('You must generate your E2EE key first. Tap “Generate E2EE key”.', { containerId: 'root-toaster' });
          return;
        }
      }

      // Fetch recipient public key
      let rec = null;
      try { rec = await apiFetch(`keys/${recipientId}`); } catch { rec = null; }

      if (!rec || !rec.publicKey) {
        const who = labelFor(selectedUser);
        if (REQUIRE_E2EE) {
          toast.error(`${who} hasn't enabled E2EE yet. Ask them to tap “Generate E2EE key”.`, {
            containerId: 'root-toaster'
          });
          return;
        } else {
          await sendPlaintext(recipientId, replyText);
          toast.info(`Message sent without encryption (recipient ${who} not E2EE-ready).`, { containerId: 'root-toaster' });
          setReplyText('');
          await fetchData();
          return;
        }
      }

      // Encrypt & send (store a local echo so our “Sent” view shows plaintext nicely)
      // Optional: if your UI wants immediate plaintext in Sent, keep a local map keyed by the POST response id.
      try {
        const enc = await encryptForRecipient(replyText, rec.publicKey);
        await apiFetch('messages/send', {
          method: 'POST',
          body: {
            recipientId,
            algo: enc.algo,
            nonce: enc.nonce,
            ciphertext: enc.ciphertext,
            recipientKeyId: rec.keyId || null,
            senderKeyId: null,
            senderEphemeralPubKey: enc.senderEphemeralPubKey
          }
        });
        toast.success('Message sent (E2EE).', { containerId: 'root-toaster' });
        setReplyText('');
        await fetchData();
      } catch (e2eeErr) {
        if (REQUIRE_E2EE) throw e2eeErr;
        await sendPlaintext(recipientId, replyText);
        toast.info('Message sent without encryption (server not ready yet).', { containerId: 'root-toaster' });
        setReplyText('');
        await fetchData();
      }

    } catch (error) {
      console.error('Error sending message:', error);
      toast.error(error.message || 'Failed to send message.', { containerId: 'root-toaster' });
    } finally {
      setIsSending(false);
    }
  }, [replyText, selectedUser, fetchData, sendPlaintext, user]);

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

  return {
    groupedMessages,
    isLoading: isLoading || isDecrypting,
    showModal,
    selectedUser,
    replyText,
    isSending,
    swipeOffsets,
    setReplyText,
    handleSelectUser,
    closeModal,
    handleReplySend,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    handleDeleteClick,
    selfE2EEReady,
    isGeneratingKey,
    generateE2EEKey,
  };
}
