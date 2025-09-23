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

// 🔧 Mode switch (build-time; set in your env or Docker)
const E2EE_MODE = (process.env.REACT_APP_E2EE_MODE || 'auto').toLowerCase(); // 'auto' | 'on' | 'off'
const PREFER_E2EE = E2EE_MODE !== 'off';
const REQUIRE_E2EE = E2EE_MODE === 'on';

// Helper: detect if a message is E2EE-formatted
const isEncryptedMsg = (m) => !!(m && m.ciphertext && m.nonce && m.senderEphemeralPubKey);

export function useInbox() {
  // raw lists from API
  const [inboxMessages, setInboxMessages] = useState([]);
  const [sentMessages, setSentMessages] = useState([]);

  // merged but not yet decrypted
  const [encryptedMerged, setEncryptedMerged] = useState([]);

  // final list used by UI (decrypted when possible)
  const [mergedMessages, setMergedMessages] = useState([]);

  // ui state
  const [selectedUser, setSelectedUser] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [swipeOffsets, setSwipeOffsets] = useState({});

  const touchStartX = useRef(null);
  const navigate = useNavigate();

  const { user } = useContext(AuthContext);
  useContext(WebSocketContext); // optional for push-refresh

  // 🔙 Back-compat: ensureMessagingKey is best-effort; errors are fine on old server
  useEffect(() => {
    if (!PREFER_E2EE) return;        // skip entirely if E2EE off
    ensureMessagingKey().catch(() => {});
  }, []);

  // 1) fetch messages (unchanged)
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

  // 2) merge & sort (but don’t decrypt here)
  useEffect(() => {
    const combined = [
      ...inboxMessages.map((m) => ({ ...m, type: 'received' })),
      ...sentMessages.map((m) => ({ ...m, type: 'sent' })),
    ].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    setEncryptedMerged(combined);
  }, [inboxMessages, sentMessages]);

  // 3) decrypt client-side when needed (WebAuthn prompt gates access)
  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (encryptedMerged.length === 0) {
        setMergedMessages([]);
        return;
      }

      // Only attempt unlock if:
      // - E2EE is preferred, and
      // - There's at least one encrypted message to decrypt
      const needsUnlock = PREFER_E2EE && encryptedMerged.some(isEncryptedMsg);

      let mySk = null;
      if (needsUnlock) {
        try {
          setIsDecrypting(true);
          mySk = await getUnlockedPrivateKey();   // triggers WebAuthn once per session
        } catch (e) {
          // 🔙 Back-compat: old server has plaintext; or user canceled unlock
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
            } catch (_) {
              // 🔙 Back-compat: keep item but show placeholder
              return { ...m, content: '[Unable to decrypt]' };
            }
          }
          // 🔙 Back-compat: legacy plaintext from old API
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

  // 4) group conversations (unchanged)
  const groupedMessages = useMemo(() => {
    if (!user) return [];
    return groupMessagesByPartner(mergedMessages, user);
  }, [mergedMessages, user]);

  // 5) UI handlers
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

  // Helper: send plaintext (old server)
  const sendPlaintext = useCallback(async (recipientId, content) => {
    await apiFetch('messages/send', {
      method: 'POST',
      body: { recipientId, content }
    });
  }, []);

  // 6) SEND: try E2EE → fallback to plaintext (based on mode)
  const handleReplySend = useCallback(async () => {
    if (!replyText.trim()) {
      toast.error('Please enter a message.');
      return;
    }
    // Keep old client-side length guard
    if (replyText.length > 4000) {
      toast.error('Message too long (max 4000 characters).');
      return;
    }

    setIsSending(true);
    try {
      const recipientId = selectedUser.userId;

      // If E2EE disabled, use legacy path immediately
      if (!PREFER_E2EE) {
        await sendPlaintext(recipientId, replyText);
        toast.success('Message sent (plaintext).');
        setReplyText('');
        await fetchData();
        return;
      }

      // Try to prepare for E2EE
      let rec = null;
      try {
        // Ensure we have our device key registered (no-op if already done)
        await ensureMessagingKey();
        // Fetch recipient public key (may 404 or be missing on old server)
        rec = await apiFetch(`keys/${recipientId}`);
      } catch (e) {
        rec = null; // treat as not ready
      }

      if (!rec || !rec.publicKey) {
        if (REQUIRE_E2EE) {
          throw new Error('Recipient is not E2EE-ready yet.');
        } else {
          // 🔙 Back-compat: no recipient key endpoint → send plaintext
          await sendPlaintext(recipientId, replyText);
          toast.info('Message sent without encryption (server not ready yet).');
          setReplyText('');
          await fetchData();
          return;
        }
      }

      // We have a recipient key → encrypt and send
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
        toast.success('Message sent (E2EE).');
        setReplyText('');
        await fetchData();
      } catch (e2eeErr) {
        // If E2EE send fails (old server doesn’t accept encrypted fields)
        if (REQUIRE_E2EE) throw e2eeErr;
        await sendPlaintext(recipientId, replyText);
        toast.info('Message sent without encryption (server not ready yet).');
        setReplyText('');
        await fetchData();
      }

    } catch (error) {
      console.error('Error sending message:', error);
      toast.error(error.message || 'Failed to send message.');
    } finally {
      setIsSending(false);
    }
  }, [replyText, selectedUser, fetchData, sendPlaintext]);

  const handleDeleteGroup = useCallback(async (group) => {
    const messageIds = group.messages.map((m) => m.id);
    try {
      await Promise.all(
        messageIds.map((id) => apiFetch(`messages/${id}`, { method: 'DELETE' }))
      );
      toast.success('Conversation deleted!');
      await fetchData();
    } catch (error) {
      console.error('Failed to delete conversation:', error);
      toast.error('Failed to delete conversation.');
    }
  }, [fetchData]);

  // Touch swipe handlers (unchanged)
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
    // data
    groupedMessages,

    // ui state
    isLoading: isLoading || isDecrypting,
    showModal,
    selectedUser,
    replyText,
    isSending,
    swipeOffsets,

    // setters
    setReplyText,

    // handlers
    handleSelectUser,
    closeModal,
    handleReplySend,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    handleDeleteClick,
  };
}
