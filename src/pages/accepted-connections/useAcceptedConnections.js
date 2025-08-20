import { useState, useEffect, useContext, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { AuthContext } from '../../context/AuthContext';
import { WebSocketContext } from '../../context/WebSocketContext';
import { apiFetch } from '../../utils/api';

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

  const handleOpenSendMessageModal = useCallback((user) => {
    setSelectedUser(user);
    setShowModal(true);
  }, []);

  const handleCloseModal = useCallback(() => {
    setShowModal(false);
    setSelectedUser(null);
    setMessage('');
  }, []);

  const handleSendMessage = useCallback(async () => {
    if (!message.trim()) {
      toast.warn('Message cannot be empty.');
      return;
    }
    try {
      await apiFetch('messages/send', {
        method: 'POST',
        body: { recipientId: selectedUser.id, content: message.trim() },
      });
      toast.success('Message sent successfully!');
      handleCloseModal();
    } catch (error) {
      console.error('Error sending message:', error.message);
      setError(error.message);
      toast.error(`Error: ${error.message}`);
      if (error.message === 'Unauthorized') navigate('/login');
    }
  }, [message, selectedUser, navigate, handleCloseModal]);

  const handleToggleMenu = useCallback((userId, event) => {
    event.stopPropagation();
    setMenuOpenFor((prev) => (prev === userId ? null : userId));
  }, []);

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
    // data
    connections,
    cacheBustValues,

    // ui
    isLoading: loading || authLoading,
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
