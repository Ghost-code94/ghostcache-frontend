import { useState, useEffect, useContext, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthContext } from '../../context/AuthContext';
import { WebSocketContext } from '../../context/WebSocketContext';
import { getAcceptedConnectionsCached } from '../../utils/acceptedConnectionsCache';

export function useMindMapPage() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useContext(AuthContext);
  const { blinkingUsers, removeBlinkingUser } = useContext(WebSocketContext);

  const [connectedUsers, setConnectedUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showStoryModal, setShowStoryModal] = useState(false);
  const [storyUserId, setStoryUserId] = useState(null);

  // Fetch accepted connections
  useEffect(() => {
    if (authLoading) return;
    if (!user) { navigate('/login'); return; }

    (async () => {
      try {
        const acceptedConnections = await getAcceptedConnectionsCached();
        const mapped = acceptedConnections.map((c) => ({
          id: Number(c.id),
          name: c.name,
          email: c.email,
          avatarUrl: c.avatarUrl,
        }));
        setConnectedUsers(mapped);
        setError('');
      } catch (err) {
        setError(err.message);
        if (err.message === 'Unauthorized') navigate('/login');
      } finally {
        setLoading(false);
      }
    })();
  }, [authLoading, user, navigate]);

  // Derived central user
  const centralUser = useMemo(() => ({
    id: Number(user?.id),
    name: user?.name || 'Me',
    avatarUrl: user?.avatarUrl,
  }), [user]);

  // Handlers
  const handleMarkUserAsRead = useCallback((senderId) => {
    removeBlinkingUser(senderId);
  }, [removeBlinkingUser]);

  const openStoryModal = useCallback((uid) => {
    setStoryUserId(Number(uid));
    setShowStoryModal(true);
  }, []);

  const closeStoryModal = useCallback(() => {
    setShowStoryModal(false);
  }, []);

  const canDeleteOwnStory = storyUserId !== null && storyUserId === centralUser.id;

  return {
    // data
    connectedUsers,
    centralUser,
    blinkingUsers,

    // ui state
    isLoading: loading || authLoading,
    error,
    showStoryModal,
    storyUserId,
    canDeleteOwnStory,

    // handlers
    handleMarkUserAsRead,
    openStoryModal,
    closeStoryModal,
  };
}
