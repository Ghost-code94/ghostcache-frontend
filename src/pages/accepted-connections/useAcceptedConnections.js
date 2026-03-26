import { useState, useEffect, useContext, useRef, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthContext } from '../../context/AuthContext';
import { WebSocketContext } from '../../context/WebSocketContext';
import { apiFetch } from '../../utils/api';
import { clearAcceptedConnectionsCache, getAcceptedConnectionsSnapshot } from '../../utils/acceptedConnectionsCache';
import { useInfiniteScroll } from '../../hooks/useInfiniteScroll';

// 🔔 UI toasts (success/info/warn at the feature level)
import { notify } from '../../ui/toast'; // <-- if your file is '../../ui/toast', swap it

// 🔐 E2EE
import { ensureMessagingKey } from '../../crypto/e2eeKeys';
import { encryptForRecipient } from '../../crypto/e2ee';

const isUnauthorized = (err) =>
  err?.status === 401 || err?.errorCode === 'UNAUTHORIZED' || err?.message === 'Unauthorized';

export function useAcceptedConnections() {
  const { user, loading: authLoading } = useContext(AuthContext);
  const { cacheBustValues } = useContext(WebSocketContext);
  const navigate = useNavigate();

  // ✅ self searchable username
  const [selfUsername, setSelfUsername] = useState('');

  // data (paged)
  const [connections, setConnections] = useState([]);
  const [loading, setLoading] = useState(true);

  // This `error` is used by the page’s error card.
  const [error, setError] = useState('');

  // pagination
  const [page, setPage] = useState(1);
  const limit = 10;
  const [hasMore, setHasMore] = useState(true);
  const [initialLoaded, setInitialLoaded] = useState(false);

  // send modal
  const [showModal, setShowModal] = useState(false);
  const [selectedUser, setSelectedUser] = useState(null);
  const [message, setMessage] = useState('');
  const messageTextareaRef = useRef(null);

  // 3-dot menu
  const [menuOpenFor, setMenuOpenFor] = useState(null);

  // E2EE self-status
  const [selfE2EEReady, setSelfE2EEReady] = useState(false);
  const [isKeyBusy, setIsKeyBusy] = useState(false);
  const [myActiveKeyId, setMyActiveKeyId] = useState(null);

  // ✅ fetch /api/user-info to learn username
  const fetchSelfUserInfo = useCallback(async () => {
    if (!user?.id) {
      setSelfUsername('');
      return;
    }
    try {
      const info = await apiFetch(`user-info?v=${Date.now()}`, { method: 'GET' });
      setSelfUsername(info?.username || '');
    } catch {
      setSelfUsername('');
    }
  }, [user?.id]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setSelfUsername('');
      return;
    }
    fetchSelfUserInfo();
  }, [authLoading, user, fetchSelfUserInfo]);

  const fetchActiveKey = useCallback(
    async (userId) => apiFetch(`keys/${userId}?v=${Date.now()}`),
    []
  );

  const probeSelfKey = useCallback(async () => {
    if (!user?.id) {
      setSelfE2EEReady(false);
      setMyActiveKeyId(null);
      return;
    }
    try {
      const k = await fetchActiveKey(user.id);
      setSelfE2EEReady(true);
      setMyActiveKeyId(k?.keyId || null);
    } catch {
      setSelfE2EEReady(false);
      setMyActiveKeyId(null);
    }
  }, [user?.id, fetchActiveKey]);

  useEffect(() => {
    probeSelfKey();
  }, [probeSelfKey]);

  useEffect(() => {
    if (showModal && messageTextareaRef.current) messageTextareaRef.current.focus();
  }, [showModal]);

  useEffect(() => {
    probeSelfKey();
  }, [cacheBustValues, probeSelfKey]);

  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === 'e2ee:pub') probeSelfKey();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [probeSelfKey]);

  /* ───────────────────────── pagination helpers ───────────────────────── */

  const mergeDedupeById = useCallback((prev, next) => {
    if (!Array.isArray(prev) || prev.length === 0) return Array.isArray(next) ? next : [];
    if (!Array.isArray(next) || next.length === 0) return prev;

    const seen = new Set(prev.map((x) => x.id));
    const merged = [...prev];
    for (const item of next) {
      if (!seen.has(item.id)) merged.push(item);
    }
    return merged;
  }, []);

  const resetPagination = useCallback(() => {
    setConnections([]);
    setPage(1);
    setHasMore(true);
    setInitialLoaded(false);
  }, []);

  const fetchConnectionsPage = useCallback(
    async ({ nextPage = 1, append = false } = {}) => {
      if (authLoading) return;

    if (!user) {
      setLoading(false);
      navigate('/login');
      return;
    }

      if (!append && nextPage === 1) {
        const cached = await getAcceptedConnectionsSnapshot();
        if (Array.isArray(cached) && cached.length > 0) {
          setConnections(cached.slice(0, limit));
          setHasMore(cached.length > limit);
          setInitialLoaded(true);
          setError('');
        }
      }

      setLoading(true);

      try {
        const data = await apiFetch(`connections/accepted?page=${nextPage}&limit=${limit}`, {
          method: 'GET',
        });

        const items = Array.isArray(data?.acceptedConnections) ? data.acceptedConnections : [];
        setHasMore(items.length === limit);

        setConnections((prev) => (!append ? items : mergeDedupeById(prev, items)));

        setPage(nextPage);
        setInitialLoaded(true);
        setError('');
      } catch (err) {
        console.error('Error fetching accepted connections:', err?.message);

        if (isUnauthorized(err)) {
          navigate('/login');
          return;
        }

        const msg = err?.message || 'Failed to fetch connections.';
        setError(msg);
        if (!append) setConnections([]);

        // Optional: if you want *this* to also toast (not just 401/402/429/5xx):
        // notify.error('conn-fetch-failed', msg);
      } finally {
        setLoading(false);
      }
    },
    [user, authLoading, navigate, limit, mergeDedupeById]
  );

  useEffect(() => {
    if (authLoading) return;
    if (!user) return;

    resetPagination();
    fetchConnectionsPage({ nextPage: 1, append: false });
  }, [user, authLoading, resetPagination, fetchConnectionsPage]);

  const loadNextPage = useCallback(() => {
    if (loading || !hasMore || !initialLoaded) return;
    fetchConnectionsPage({ nextPage: page + 1, append: true });
  }, [loading, hasMore, initialLoaded, fetchConnectionsPage, page]);

  const { sentinelRef } = useInfiniteScroll({
    onLoadMore: loadNextPage,
    enabled: initialLoaded && hasMore && !loading,
    rootMargin: '600px 0px',
    threshold: 0.01,
  });

  const renderedConnections = useMemo(() => {
    if (!Array.isArray(connections)) return [];
    return connections.map((c) => {
      const userIdStr = String(c.id);
      const cacheBustValue = cacheBustValues?.[userIdStr] || '';
      const baseUrl = c.avatarUrl || '/default-avatar.jpg';
      const separator = baseUrl.includes('?') ? '&' : '?';
      const avatarUrl = cacheBustValue ? `${baseUrl}${separator}cacheBust=${cacheBustValue}` : baseUrl;
      return { ...c, avatarUrl };
    });
  }, [connections, cacheBustValues]);

  /* ───────────────────────── UI actions ───────────────────────── */

  const handleViewProfile = useCallback((userId) => {
    navigate(`/profile/${userId}`);
  }, [navigate]);

  const handleOpenSendMessageModal = useCallback(
    async (u) => {
      setSelectedUser(u);
      setShowModal(true);
      await probeSelfKey();
    },
    [probeSelfKey]
  );

  const handleCloseModal = useCallback(() => {
    setShowModal(false);
    setSelectedUser(null);
    setMessage('');
  }, []);

  const handleToggleMenu = useCallback((userId, event) => {
    event.stopPropagation();
    setMenuOpenFor((prev) => (prev === userId ? null : userId));
  }, []);

  const handleRemoveConnection = useCallback(
    async (targetUserId) => {
      try {
        await apiFetch('connections/remove', { method: 'DELETE', body: { targetUserId } });
        await clearAcceptedConnectionsCache();
        setMenuOpenFor(null);

        notify.success('conn-removed', 'Connection successfully removed.');

        resetPagination();
        fetchConnectionsPage({ nextPage: 1, append: false });
      } catch (err) {
        if (isUnauthorized(err)) {
          navigate('/login');
          return;
        }
        notify.error('conn-remove-failed', err?.message ? `Failed to remove connection: ${err.message}` : 'Failed to remove connection.');
        console.error(err);
      }
    },
    [resetPagination, fetchConnectionsPage, navigate]
  );

  const handleGenerateKey = useCallback(async () => {
    if (!user?.id) {
      notify.error('gen-no-login', 'Please log in first.');
      navigate('/login');
      return;
    }
    if (isKeyBusy) return;

    setIsKeyBusy(true);
    try {
      await ensureMessagingKey(user);
      await probeSelfKey();
      notify.success('e2ee-enabled', 'E2EE enabled on this device.');
    } catch (e) {
      console.error('E2EE setup failed:', e);
      notify.error('e2ee-setup-failed', e?.message || 'E2EE setup failed.');
    } finally {
      setIsKeyBusy(false);
    }
  }, [user, isKeyBusy, probeSelfKey, navigate]);

  const sendE2EE = useCallback(
    async (recipientId, content) => {
      try {
        await ensureMessagingKey(user);
      } catch (_) {}
      await probeSelfKey();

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
            senderEphemeralPubKey: enc.senderEphemeralPubKey,
          },
        });
      };

      try {
        return await doSend(rec);
      } catch (err) {
        const msg = String(err?.message || '');
        const isStale =
          err?.status === 409 ||
          /STALE_RECIPIENT_KEY/i.test(msg) ||
          err?.data?.error === 'STALE_RECIPIENT_KEY';

        if (!isStale) throw err;

        const fresh = await fetchActiveKey(recipientId);
        if (fresh?.keyId === rec?.keyId) throw err;
        return doSend(fresh);
      }
    },
    [fetchActiveKey, myActiveKeyId, user, probeSelfKey]
  );

  const handleSendMessage = useCallback(async () => {
    if (!message.trim()) {
      notify.warn('msg-empty', 'Message cannot be empty.');
      return;
    }

    try {
      // Ensure sender has key
      if (!selfE2EEReady) {
        await handleGenerateKey();
        await probeSelfKey();
      }

      if (!selfE2EEReady) {
        notify.error('e2ee-not-enabled', 'Enable E2EE first: click “Generate E2EE Key”.');
        return;
      }

      await sendE2EE(selectedUser.id, message.trim());
      notify.success('msg-sent-e2ee', 'Message sent (E2EE)!');
      handleCloseModal();
    } catch (error) {
      const notReady =
        /No active public key/i.test(String(error?.message || '')) || error?.status === 404;

      if (notReady) {
        notify.error(
          'recipient-no-key',
          'Recipient has not enabled E2EE yet. Ask them to generate their E2EE key.'
        );
      } else {
        notify.error('msg-send-failed', error?.message ? `Error: ${error.message}` : 'Failed to send message.');
      }

      if (isUnauthorized(error)) navigate('/login');
    }
  }, [
    message,
    selectedUser,
    navigate,
    handleCloseModal,
    sendE2EE,
    selfE2EEReady,
    handleGenerateKey,
    probeSelfKey,
  ]);

  return {
    // data
    connections: renderedConnections,
    cacheBustValues,

    // pagination
    initialLoaded,
    page,
    limit,
    hasMore,
    sentinelRef,

    isLoading: loading || authLoading,
    error,

    showModal,
    selectedUser,
    message,
    menuOpenFor,
    messageTextareaRef,

    // e2ee status
    selfE2EEReady,
    isKeyBusy,
    myActiveKeyId,

    // self username
    selfUsername,

    setMessage,

    handleViewProfile,
    handleOpenSendMessageModal,
    handleCloseModal,
    handleSendMessage,
    handleToggleMenu,
    handleRemoveConnection,
    handleGenerateKey,
  };
}
