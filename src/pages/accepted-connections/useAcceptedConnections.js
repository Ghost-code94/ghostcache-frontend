import { useState, useEffect, useContext, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { AuthContext } from '../../context/AuthContext';
import { WebSocketContext } from '../../context/WebSocketContext';
import { apiFetch } from '../../utils/api';

// 🔐
import { ensureMessagingKey } from '../../crypto/e2eeKeys';
import { encryptForRecipient } from '../../crypto/e2ee';

export function useAcceptedConnections() {
  const { user, loading: authLoading } = useContext(AuthContext);
  const { cacheBustValues } = useContext(WebSocketContext);
  const navigate = useNavigate();

  const [connections, setConnections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showModal, setShowModal] = useState(false);
  const [selectedUser, setSelectedUser] = useState(null);
  const [message, setMessage] = useState('');
  const messageTextareaRef = useRef(null);

  const [myActiveKeyId, setMyActiveKeyId] = useState(null);
  const fetchActiveKey = useCallback(async (userId) => apiFetch(`keys/${userId}?v=${Date.now()}`), []);

  // probe my active keyId
  useEffect(() => {
    if (!user?.id) return;
    (async () => {
      try {
        const k = await fetchActiveKey(user.id);
        setMyActiveKeyId(k?.keyId || null);
      } catch {
        setMyActiveKeyId(null);
      }
    })();
  }, [user?.id, fetchActiveKey]);

  const fetchConnections = useCallback(async () => {
    if (authLoading) return;
    if (!user) {
      toast.error('You are not logged in. Please log in.');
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
      else toast.error(err.message || 'Failed to fetch connections.');
    } finally {
      setLoading(false);
    }
  }, [user, authLoading, navigate]);

  useEffect(() => { fetchConnections(); }, [fetchConnections]);
  useEffect(() => { if (showModal && messageTextareaRef.current) messageTextareaRef.current.focus(); }, [showModal]);
  useEffect(() => { fetchConnections(); }, [cacheBustValues, fetchConnections]);

  const handleViewProfile = useCallback((userId) => { navigate(`/profile/${userId}`); }, [navigate]);
  const handleOpenSendMessageModal = useCallback((u) => { setSelectedUser(u); setShowModal(true); }, []);
  const handleCloseModal = useCallback(() => { setShowModal(false); setSelectedUser(null); setMessage(''); }, []);

  // --- NEW: E2EE send with stale-key auto-retry ---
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

  const handleSendMessage = useCallback(async () => {
    if (!message.trim()) {
      toast.warn('Message cannot be empty.');
      return;
    }
    try {
      await sendE2EE(selectedUser.id, message.trim());
      toast.success('Message sent (E2EE)!');
      handleCloseModal();
    } catch (error) {
      const notReady = /No active public key/i.test(String(error?.message || '')) || error?.status === 404;
      if (notReady) {
        toast.error('Recipient has not enabled E2EE yet. Ask them to open the app and generate their E2EE key.');
      } else {
        toast.error(`Error: ${error.message || 'failed to send'}`);
      }
      if (error.message === 'Unauthorized') navigate('/login');
    }
  }, [message, selectedUser, navigate, handleCloseModal, sendE2EE]);

  const handleToggleMenu = useCallback((userId, event) => {
    event.stopPropagation();
    setMenuOpenFor((prev) => (prev === userId ? null : userId));
  }, []);
  const [menuOpenFor, setMenuOpenFor] = useState(null);

  const handleRemoveConnection = useCallback(async (targetUserId) => {
    try {
      await apiFetch('connections/remove', { method: 'DELETE', body: { targetUserId } });
      toast.success('Connection successfully removed');
      setMenuOpenFor(null);
      fetchConnections();
    } catch (err) {
      toast.error(`Failed to remove connection: ${err.message}`);
      console.error(err);
    }
  }, [fetchConnections]);

  return {
    connections,
    cacheBustValues,
    isLoading: loading || authLoading,
    error,
    showModal,
    selectedUser,
    message,
    menuOpenFor,
    messageTextareaRef,
    setMessage,
    handleViewProfile,
    handleOpenSendMessageModal,
    handleCloseModal,
    handleSendMessage,
    handleToggleMenu,
    handleRemoveConnection,
  };
}