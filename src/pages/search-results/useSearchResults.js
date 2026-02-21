import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AuthContext } from '../../context/AuthContext';
import { apiFetch } from '../../utils/api';

const isUnauthorized = (err) =>
  err?.status === 401 || err?.errorCode === 'UNAUTHORIZED' || err?.message === 'Unauthorized';

export function useSearchResults() {
  const { user, loading: authLoading } = useContext(AuthContext);
  const navigate = useNavigate();
  const location = useLocation();

  const [users, setUsers] = useState([]);
  const [query, setQuery] = useState('');
  const [connections, setConnections] = useState({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // modal state
  const [showModal, setShowModal] = useState(false);
  const [selectedUser, setSelectedUser] = useState(null);
  const [message, setMessage] = useState('');
  const messageTextareaRef = useRef(null);

  // autofocus textarea when modal opens
  useEffect(() => {
    if (showModal && messageTextareaRef.current) {
      messageTextareaRef.current.focus();
    }
  }, [showModal]);

  const fetchConnectionStatuses = useCallback(
    async (fetchedUsers) => {
      const userIds = fetchedUsers.map((u) => Number(u.id)).filter((n) => Number.isFinite(n));
      if (userIds.length === 0) {
        setConnections({});
        return;
      }

      try {
        const data = await apiFetch('connections/status', {
          method: 'POST',
          body: { userIds },
          // optional if you add this to apiFetch:
          // suppressAuthToast: true,
        });

        const statusMap = {};
        (data.connections || []).forEach((conn) => {
          statusMap[conn.userId] = conn.status;
        });
        setConnections(statusMap);
      } catch (err) {
        if (isUnauthorized(err)) navigate('/login');
        // otherwise: silent. apiFetch will toast for the big buckets already.
      }
    },
    [navigate]
  );

  // Extract query + fetch users
  useEffect(() => {
    const searchParams = new URLSearchParams(location.search);
    const q = (searchParams.get('query') || '').trim();

    setQuery(q);

    // Clear state when query is empty
    if (!q) {
      setUsers([]);
      setConnections({});
      setError('');
      setLoading(false);
      return;
    }

    let alive = true;

    (async () => {
      setLoading(true);
      setError('');

      try {
        const data = await apiFetch(`search-users?query=${encodeURIComponent(q)}`, {
          method: 'GET',
          // optional if you add this to apiFetch:
          // suppressAuthToast: true,
        });

        if (!alive) return;

        const usersWithIntIds = (data.users || []).map((u) => ({ ...u, id: Number(u.id) }));
        setUsers(usersWithIntIds);

        // Best-effort: don't let status lookup break results
        fetchConnectionStatuses(usersWithIntIds);
      } catch (err) {
        if (!alive) return;

        setUsers([]);
        setConnections({});

        if (isUnauthorized(err)) {
          navigate('/login');
          return;
        }

        // Keep this lightweight. Centralized toasts already cover most cases.
        // Only set inline error if you want a page message.
        setError(err?.message || 'Failed to load search results.');
      } finally {
        if (alive) setLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [location.search, navigate, fetchConnectionStatuses]);

  // Handlers
  const handleUserClick = useCallback((u) => navigate(`/profile/${u.id}`), [navigate]);
  const handleViewClick = useCallback((u) => navigate(`/profile/${u.id}`), [navigate]);

  const handleConnectClick = useCallback(
    async (u) => {
      try {
        await apiFetch('connections/request', {
          method: 'POST',
          body: { targetUserId: Number(u.id) },
          // optional if you add this to apiFetch:
          // suppressAuthToast: true,
        });

        setConnections((prev) => ({ ...prev, [u.id]: 'pending' }));
      } catch (err) {
        if (isUnauthorized(err)) navigate('/login');
        // otherwise silent; apiFetch handles toasts
      }
    },
    [navigate]
  );

  const handleMessageClick = useCallback((u) => {
    setSelectedUser(u);
    setShowModal(true);
  }, []);

  const handleSendMessage = useCallback(async () => {
    if (!message.trim() || !selectedUser?.email) return;

    try {
      await apiFetch('messages/send', {
        method: 'POST',
        body: {
          recipientEmail: selectedUser.email,
          content: message.trim(),
        },
        // optional if you add this to apiFetch:
        // suppressAuthToast: true,
      });

      setShowModal(false);
      setMessage('');
      // no need to setError('') unless you show inline error UI
    } catch (err) {
      if (isUnauthorized(err)) navigate('/login');
      // otherwise silent; apiFetch handles toasts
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