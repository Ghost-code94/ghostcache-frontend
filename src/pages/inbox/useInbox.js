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

  // 🔓 Surface E2EE setup instead of swallowing errors
  useEffect(() => {
    if (!PREFER_E2EE) return;
    if (!user) return;

    const promptSetup = (reason) => {
      console.warn('E2EE setup needed:', reason);
      toast.info('Enable end-to-end encryption: click to set up', {
        containerId: 'root-toaster',
        autoClose: false,
        closeOnClick: false,
        onClick: async () => {
          try {
            await ensureMessagingKey(user);        // triggers WebAuthn / passkey flow or fallback
            toast.success('E2EE enabled on this device', { containerId: 'root-toaster' });
            // Refresh after publishing our public key so others can encrypt to us
            await fetchData();
          } catch (e) {
            toast.error(e?.message || 'E2EE setup failed. Make sure biometrics/WebAuthn are available, or try another browser.', {
              containerId: 'root-toaster',
            });
          }
        },
      });
    };

    ensureMessagingKey(user).catch(promptSetup);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]); // fetchData is declared below; we don't want it to retrigger this effect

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
          mySk = await getUnlockedPrivateKey();   // triggers WebAuthn once per session (or passphrase fallback)
        } catch (e) {
          // Back-compat: old server has plaintext; or user canceled unlock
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
              return { ...m, content: '[Unable to decrypt]' };
            }
          }
          return m; // legacy plaintext or no key unlocked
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

      // If E2EE disabled, use legacy path immediately
      if (!PREFER_E2EE) {
        await sendPlaintext(recipientId, replyText);
        toast.success('Message sent (plaintext).', { containerId: 'root-toaster' });
        setReplyText('');
        await fetchData();
        return;
      }

      // Ensure we try to publish our device key (so others can reply to us E2EE)
      try { await ensureMessagingKey(user); }
      catch (err) {
        console.warn('ensureMessagingKey during send:', err);
        toast.info('Click to enable E2EE on this device', {
          containerId: 'root-toaster',
          autoClose: false,
          closeOnClick: false,
          onClick: async () => {
            try { await ensureMessagingKey(user); toast.success('E2EE enabled', { containerId: 'root-toaster' }); }
            catch (e) { toast.error(e?.message || 'E2EE setup failed', { containerId: 'root-toaster' }); }
          }
        });
        // Continue sending attempt; our key publish is not required to send to others
      }

      // Fetch recipient public key (may 404 if they haven't enabled E2EE)
      let rec = null;
      try {
        rec = await apiFetch(`keys/${recipientId}`);
      } catch {
        rec = null;
      }

      if (!rec || !rec.publicKey) {
        if (REQUIRE_E2EE) {
          toast.error('Recipient has not enabled E2EE yet. Ask them to open the app and tap “Enable end-to-end encryption”.', {
            containerId: 'root-toaster'
          });
          return;
        } else {
          await sendPlaintext(recipientId, replyText);
          toast.info('Message sent without encryption (recipient not E2EE-ready).', { containerId: 'root-toaster' });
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
      await Promise.all(
        messageIds.map((id) => apiFetch(`messages/${id}`, { method: 'DELETE' }))
      );
      toast.success('Conversation deleted!', { containerId: 'root-toaster' });
      await fetchData();
    } catch (error) {
      console.error('Failed to delete conversation:', error);
      toast.error('Failed to delete conversation.', { containerId: 'root-toaster' });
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
