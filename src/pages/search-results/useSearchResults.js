import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AuthContext } from '../../context/AuthContext';
import { apiFetch } from '../../utils/api';

export function useSearchResults() {
  const { user, loading: authLoading } = useContext(AuthContext);
  const navigate = useNavigate();
  const location = useLocation();

  const [users, setUsers] = useState([]);
  const [query, setQuery] = useState('');
  const [connections, setConnections] = useState({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  // modal state
  const [showModal, setShowModal] = useState(false);
  const [selectedUser, setSelectedUser] = useState(null);
  const [message, setMessage] = useState('');
  const messageTextareaRef = useRef(null);

  const fetchConnectionStatuses = useCallback(async (fetchedUsers) => {
    try {
      const userIds = fetchedUsers.map((u) => Number(u.id));
      if (userIds.length === 0) {
        setConnections({});
        return;
      }
      const data = await apiFetch('connections/status', {
        method: 'POST',
        body: { userIds },
      });
      const statusMap = {};
      (data.connections || []).forEach((conn) => {
        statusMap[conn.userId] = conn.status;
      });
      setConnections(statusMap);
    } catch (err) {
      // no toast: surface error through state if you want to render it
      setError(err?.message || 'Failed to load connection statuses.');
    }
  }, []);

  // Extract query + fetch users
  useEffect(() => {
    const searchParams = new URLSearchParams(location.search);
    const q = searchParams.get('query') || '';
    setQuery(q);

    if (q.trim() === '') {
      setUsers([]);
      setConnections({});
      setLoading(false);
      setError('');
      return;
    }

    (async () => {
      setLoading(true);
      setError('');
      try {
        const data = await apiFetch(`search-users?query=${encodeURIComponent(q.trim())}`, {
          method: 'GET',
        });
        const usersWithIntIds = (data.users || []).map((u) => ({ ...u, id: Number(u.id) }));
        setUsers(usersWithIntIds);
        await fetchConnectionStatuses(usersWithIntIds);
      } catch (err) {
        setError(err?.message || 'Failed to load users.');
        setUsers([]);
        setConnections({});
        if (err?.errorCode === 'UNAUTHORIZED' || err?.message === 'Unauthorized') {
          navigate('/login');
        }
      } finally {
        setLoading(false);
      }
    })();
  }, [location.search, navigate, fetchConnectionStatuses]);

  // autofocus textarea when modal opens
  useEffect(() => {
    if (showModal && messageTextareaRef.current) {
      messageTextareaRef.current.focus();
    }
  }, [showModal]);

  // Handlers
  const handleUserClick = useCallback((u) => navigate(`/profile/${u.id}`), [navigate]);
  const handleViewClick = useCallback((u) => navigate(`/profile/${u.id}`), [navigate]);

  const handleConnectClick = useCallback(
    async (u) => {
      try {
        await apiFetch('connections/request', {
          method: 'POST',
          body: { targetUserId: Number(u.id) },
        });
        setConnections((prev) => ({ ...prev, [u.id]: 'pending' }));
      } catch (err) {
        if (err?.errorCode === 'UNAUTHORIZED' || err?.message === 'Unauthorized') {
          navigate('/login');
        } else {
          setError(err?.message || 'Failed to send connection request.');
        }
      }
    },
    [navigate]
  );

  const handleMessageClick = useCallback((u) => {
    setSelectedUser(u);
    setShowModal(true);
  }, []);

  const handleSendMessage = useCallback(async () => {
    if (!message.trim()) return;

    try {
      await apiFetch('messages/send', {
        method: 'POST',
        body: {
          recipientEmail: selectedUser.email, // keeping parity with your original
          content: message.trim(),
        },
      });
      setShowModal(false);
      setMessage('');
      setError('');
    } catch (err) {
      if (err?.errorCode === 'UNAUTHORIZED' || err?.message === 'Unauthorized') {
        navigate('/login');
      } else {
        setError(err?.message || 'Failed to send message.');
      }
    }
  }, [message, selectedUser, navigate]);

  return {
    // from context
    authLoading,
    user,

    // state
    users,
    query,
    error,
    loading,
    connections,
    showModal,
    selectedUser,
    message,
    messageTextareaRef,

    // setters
    setShowModal,
    setMessage,

    // handlers
    handleUserClick,
    handleViewClick,
    handleConnectClick,
    handleMessageClick,
    handleSendMessage,
  };
}