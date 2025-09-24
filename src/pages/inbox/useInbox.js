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

  // NEW: track whether *we* are published on the server (for clearer toasts)
  const [selfE2EEReady, setSelfE2EEReady] = useState(false);

  const touchStartX = useRef(null);
  const navigate = useNavigate();
  const { user } = useContext(AuthContext);
  useContext(WebSocketContext);

  // One-time setup attempt (surface CTA on failure)
  useEffect(() => {
    if (!PREFER_E2EE || !user) return;
    const promptSetup = (reason) => {
      console.warn('E2EE setup needed:', reason);
      toast.info('Enable end-to-end encryption: click to set up', {
        containerId: 'root-toaster',
        autoClose: false,
        closeOnClick: false,
        onClick: async () => {
          try {
            await ensureMessagingKey(user);
            toast.success('E2EE enabled on this device', { containerId: 'root-toaster' });
            await fetchData();
            // Re-check our published key
            try { await apiFetch(`keys/${user.id}`); setSelfE2EEReady(true); } catch { setSelfE2EEReady(false); }
          } catch (e) {
            toast.error(e?.message || 'E2EE setup failed.', { containerId: 'root-toaster' });
          }
        },
      });
    };
    ensureMessagingKey(user)
      .then(async () => {
        // Verify our key is on the server so others can encrypt to us
        try { await apiFetch(`keys/${user.id}`); setSelfE2EEReady(true); }
        catch { setSelfE2EEReady(false); }
      })
      .catch(promptSetup);
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
          if (mySk && isEncryptedMsg(m)) {
            try {
              const content = await decryptFromSender({
                ciphertextB64: m.ciphertext,
                nonceB64: m.nonce,
                senderEphemeralPubKeyB64: m.senderEphemeralPubKey,
                myPrivateKeyRaw: mySk
              });
              return { ...m, content };
            } catch {
              return { ...m, content: '[Unable to decrypt]' };
            }
          }
          return m;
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

  // Helper to name users nicely in toasts
  const labelFor = (u) => u?.name || u?.email || `User ${u?.userId || ''}`;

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

      // Best-effort ensure our device is E2EE-ready (doesn't block send)
      try { await ensureMessagingKey(user); } catch (_) {}

      // Fetch recipient public key
      let rec = null;
      try { rec = await apiFetch(`keys/${recipientId}`); } catch { rec = null; }

      if (!rec || !rec.publicKey) {
        // 🔴 This is the case causing “E2EE not enabled” – but it’s the *recipient*
        const who = labelFor(selectedUser);
        if (REQUIRE_E2EE) {
          toast.error(`${who} hasn't enabled E2EE yet. Ask them to open the app and tap “Enable end-to-end encryption”.`, {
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

      // Encrypt & send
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
    // expose readiness flag if you want to badge your UI
    selfE2EEReady,
  };
}
