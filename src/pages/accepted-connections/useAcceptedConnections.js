import { useState, useEffect, useContext, useRef, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { AuthContext } from '../../context/AuthContext';
import { WebSocketContext } from '../../context/WebSocketContext';
import { apiFetch } from '../../utils/api';

import { useInfiniteScroll } from '../../hooks/useInfiniteScroll';

// 🔐 E2EE
import { ensureMessagingKey } from '../../crypto/e2eeKeys';
import { encryptForRecipient } from '../../crypto/e2ee';

export function useAcceptedConnections() {
  const { user, loading: authLoading } = useContext(AuthContext);
  const { cacheBustValues } = useContext(WebSocketContext);
  const navigate = useNavigate();

  // ✅ NEW: self searchable username
  const [selfUsername, setSelfUsername] = useState('');

  // data (paged)
  const [connections, setConnections] = useState([]);
  const [loading, setLoading] = useState(true);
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

  // ✅ NEW: fetch /api/user-info to learn username
  const fetchSelfUserInfo = useCallback(async () => {
    if (!user?.id) {
      setSelfUsername('');
      return;
    }
    try {
      const info = await apiFetch(`user-info?v=${Date.now()}`, { method: 'GET' });
      setSelfUsername(info?.username || '');
    } catch (e) {
      // not fatal; page can still work
      setSelfUsername('');
    }
  }, [user?.id]);

  // call once when user becomes available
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
        toast.error('You are not logged in. Please log in.', { containerId: 'root-toaster' });
        setLoading(false);
        navigate('/login');
        return;
      }

      setLoading(true);
      try {
        const data = await apiFetch(`connections/accepted?page=${nextPage}&limit=${limit}`, {
          method: 'GET'
        });

        const items = Array.isArray(data?.acceptedConnections) ? data.acceptedConnections : [];

        setHasMore(items.length === limit);

        setConnections((prev) => {
          if (!append) return items;
          return mergeDedupeById(prev, items);
        });

        setPage(nextPage);
        setInitialLoaded(true);
        setError('');
      } catch (err) {
        console.error('Error fetching accepted connections:', err?.message);
        setError(err?.message || 'Failed to fetch connections.');

        if (String(err?.message || '') === 'Unauthorized') {
          navigate('/login');
          return;
        }

        toast.error(err?.message || 'Failed to fetch connections.', { containerId: 'root-toaster' });
        if (!append) setConnections([]);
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
    threshold: 0.01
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
        toast.success('Connection successfully removed', { containerId: 'root-toaster' });
        setMenuOpenFor(null);

        resetPagination();
        fetchConnectionsPage({ nextPage: 1, append: false });
      } catch (err) {
        toast.error(`Failed to remove connection: ${err?.message}`, { containerId: 'root-toaster' });
        console.error(err);
      }
    },
    [resetPagination, fetchConnectionsPage]
  );

  const handleGenerateKey = useCallback(async () => {
    if (!user?.id) {
      toast.error('Please log in first.', { containerId: 'root-toaster' });
      return;
    }
    if (isKeyBusy) return;

    setIsKeyBusy(true);
    try {
      await ensureMessagingKey(user);
      await probeSelfKey();
      toast.success('E2EE enabled on this device.', { containerId: 'root-toaster' });
    } catch (e) {
      console.error('E2EE setup failed:', e);
      toast.error(e?.message || 'E2EE setup failed.', { containerId: 'root-toaster' });
    } finally {
      setIsKeyBusy(false);
    }
  }, [user, isKeyBusy, probeSelfKey]);

  const sendE2EE = useCallback(
    async (recipientId, content) => {
      try { await ensureMessagingKey(user); } catch (_) {}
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
            senderEphemeralPubKey: enc.senderEphemeralPubKey
          }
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
      toast.warn('Message cannot be empty.', { containerId: 'root-toaster' });
      return;
    }
    try {
      if (!selfE2EEReady) {
        try { await handleGenerateKey(); } catch {}
        if (!selfE2EEReady) {
          toast.error('Enable E2EE first: click “Generate E2EE Key”.', { containerId: 'root-toaster' });
          return;
        }
      }

      await sendE2EE(selectedUser.id, message.trim());
      toast.success('Message sent (E2EE)!', { containerId: 'root-toaster' });
      handleCloseModal();
    } catch (error) {
      const notReady =
        /No active public key/i.test(String(error?.message || '')) || error?.status === 404;

      if (notReady) {
        toast.error('Recipient has not enabled E2EE yet. Ask them to generate their E2EE key.', {
          containerId: 'root-toaster'
        });
      } else {
        toast.error(`Error: ${error?.message || 'failed to send'}`, { containerId: 'root-toaster' });
      }

      if (String(error?.message || '') === 'Unauthorized') navigate('/login');
    }
  }, [
    message,
    selectedUser,
    navigate,
    handleCloseModal,
    sendE2EE,
    selfE2EEReady,
    handleGenerateKey
  ]);

  return {
    // data
    connections: renderedConnections,
    cacheBustValues,

    // ✅ expose these (your page references initialLoaded)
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

    // ✅ NEW: self username for UI
    selfUsername,

    setMessage,

    handleViewProfile,
    handleOpenSendMessageModal,
    handleCloseModal,
    handleSendMessage,
    handleToggleMenu,
    handleRemoveConnection,
    handleGenerateKey
  };
}
