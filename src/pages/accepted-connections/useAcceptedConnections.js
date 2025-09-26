import { useState, useEffect, useContext, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { AuthContext } from '../../context/AuthContext';
import { WebSocketContext } from '../../context/WebSocketContext';
import { apiFetch } from '../../utils/api';

// 🔐 E2EE
import { encryptForRecipient } from '../../crypto/e2ee';

const E2EE_MODE = (process.env.REACT_APP_E2EE_MODE || 'auto').toLowerCase();
const PREFER_E2EE = E2EE_MODE !== 'off';
const REQUIRE_E2EE = E2EE_MODE === 'on';

export function useAcceptedConnections() {
  const { user, loading: authLoading } = useContext(AuthContext);
  const { cacheBustValues } = useContext(WebSocketContext);
  const navigate = useNavigate();

  const [connections, setConnections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Send Message modal state
  const [showModal, setShowModal] = useState(false);
  const [selectedUser, setSelectedUser] = useState(null);
  const [message, setMessage] = useState('');
  const messageTextareaRef = useRef(null);

  // Three-dot menu state
  const [menuOpenFor, setMenuOpenFor] = useState(null);

  // Optional: sending spinner
  const [isSending, setIsSending] = useState(false);

  const fetchConnections = useCallback(async () => {
    if (authLoading) return;
    if (!user) {
      toast.error('You are not logged in. Please log in.', { containerId: 'root-toaster' });
      setLoading(false);
      navigate('/login');
      return;
    }
    try {
      setLoading(true);
      const data = await apiFetch('connections/accepted', { method: 'GET' });
      setConnections(data.acceptedConnections || []);
      setError('');
    } catch (err) {
      console.error('Error fetching accepted connections:', err.message);
      setError(err.message);
      if (err.message === 'Unauthorized') navigate('/login');
      else toast.error(err.message || 'Failed to fetch connections.', { containerId: 'root-toaster' });
    } finally {
      setLoading(false);
    }
  }, [user, authLoading, navigate]);

  useEffect(() => { fetchConnections(); }, [fetchConnections]);

  // Focus textarea when modal opens
  useEffect(() => {
    if (showModal && messageTextareaRef.current) {
      messageTextareaRef.current.focus();
    }
  }, [showModal]);

  // Re-fetch when avatars cache-bust changes
  useEffect(() => { fetchConnections(); }, [cacheBustValues, fetchConnections]);

  // Navigation + actions
  const handleViewProfile = useCallback((userId) => {
    navigate(`/profile/${userId}`);
  }, [navigate]);

  const handleOpenSendMessageModal = useCallback((u) => {
    setSelectedUser(u);
    setShowModal(true);
  }, []);

  const handleCloseModal = useCallback(() => {
    setShowModal(false);
    setSelectedUser(null);
    setMessage('');
  }, []);

  const labelFor = (u) => u?.name || u?.email || `User ${u?.id || ''}`;

  const sendPlaintext = useCallback(async (recipientId, content) => {
    await apiFetch('messages/send', { method: 'POST', body: { recipientId, content } });
  }, []);

  const handleSendMessage = useCallback(async () => {
    const text = message.trim();
    if (!text) {
      toast.warn('Message cannot be empty.', { containerId: 'root-toaster' });
      return;
    }
    if (!selectedUser?.id) {
      toast.error('No recipient selected.', { containerId: 'root-toaster' });
      return;
    }

    setIsSending(true);
    try {
      const recipientId = selectedUser.id;

      // If E2EE is OFF → always plaintext
      if (!PREFER_E2EE) {
        await sendPlaintext(recipientId, text);
        toast.success('Message sent successfully!', { containerId: 'root-toaster' });
        handleCloseModal();
        return;
      }

      // If E2EE is REQUIRED → ensure *our* published key exists on the server
      if (REQUIRE_E2EE) {
        try {
          await apiFetch(`keys/${user.id}`);
        } catch {
          toast.error('You must generate your E2EE key first. Go to Inbox and tap “Generate E2EE key”.', {
            containerId: 'root-toaster'
          });
          return;
        }
      }

      // Fetch recipient pubkey
      let rec = null;
      try {
        rec = await apiFetch(`keys/${recipientId}`);
      } catch {
        rec = null;
      }

      // If recipient isn’t E2EE-ready
      if (!rec || !rec.publicKey) {
        const who = labelFor(selectedUser);
        if (REQUIRE_E2EE) {
          toast.error(`${who} hasn’t enabled E2EE yet. Ask them to tap “Generate E2EE key”.`, {
            containerId: 'root-toaster'
          });
          return;
        } else {
          await sendPlaintext(recipientId, text);
          toast.info(`Message sent without encryption (recipient ${who} not E2EE-ready).`, { containerId: 'root-toaster' });
          handleCloseModal();
          return;
        }
      }

      // Encrypt & send E2EE
      const enc = await encryptForRecipient(text, rec.publicKey);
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

      toast.success('Message sent (E2EE)!', { containerId: 'root-toaster' });
      handleCloseModal();
    } catch (error) {
      console.error('Error sending message:', error.message || error);
      setError(error.message);
      toast.error(`Error: ${error.message}`, { containerId: 'root-toaster' });
      if (error.message === 'Unauthorized') navigate('/login');
    } finally {
      setIsSending(false);
    }
  }, [message, selectedUser, user?.id, navigate, sendPlaintext, handleCloseModal]);

  const handleToggleMenu = useCallback((userId, event) => {
    event.stopPropagation();
    setMenuOpenFor((prev) => (prev === userId ? null : userId));
  }, []);

  const handleRemoveConnection = useCallback(async (targetUserId) => {
    try {
      await apiFetch('connections/remove', { method: 'DELETE', body: { targetUserId } });
      toast.success('Connection successfully removed', { containerId: 'root-toaster' });
      setMenuOpenFor(null);
      fetchConnections();
    } catch (err) {
      toast.error(`Failed to remove connection: ${err.message}`, { containerId: 'root-toaster' });
      console.error(err);
    }
  }, [fetchConnections]);

  return {
    // data
    connections,
    cacheBustValues,

    // ui
    isLoading: loading || authLoading || isSending,
    error,
    showModal,
    selectedUser,
    message,
    menuOpenFor,
    messageTextareaRef,

    // setters
    setMessage,

    // handlers
    handleViewProfile,
    handleOpenSendMessageModal,
    handleCloseModal,
    handleSendMessage,
    handleToggleMenu,
    handleRemoveConnection,
  };
}
