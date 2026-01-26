import { useState, useEffect, useContext, useRef, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { AuthContext } from '../../context/AuthContext';
import { WebSocketContext } from '../../context/WebSocketContext';
import { apiFetch } from '../../utils/api';

// ✅ infinite scroll hook (same pattern as LiveFeedSection)
import { useInfiniteScroll } from '../../hooks/useInfiniteScroll';

// 🔐 E2EE
import { ensureMessagingKey } from '../../crypto/e2eeKeys';
import { encryptForRecipient } from '../../crypto/e2ee';

export function useAcceptedConnections() {
  const { user, loading: authLoading } = useContext(AuthContext);
  const { cacheBustValues } = useContext(WebSocketContext);
  const navigate = useNavigate();

  // data (paged)
  const [connections, setConnections] = useState([]);
  const [loading, setLoading] = useState(true); // "current request" loading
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

  // probe once on mount + when auth/cache events happen
  useEffect(() => {
    probeSelfKey();
  }, [probeSelfKey]);

  useEffect(() => {
    if (showModal && messageTextareaRef.current) messageTextareaRef.current.focus();
  }, [showModal]);

  useEffect(() => {
    probeSelfKey();
  }, [cacheBustValues, probeSelfKey]);

  // refresh on localStorage changes (e.g., generated in another route)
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
        // ✅ use query params your server now expects: /connections/accepted?page&limit
        const data = await apiFetch(`connections/accepted?page=${nextPage}&limit=${limit}`, {
          method: 'GET'
        });

        const items = Array.isArray(data?.acceptedConnections) ? data.acceptedConnections : [];

        // if we got fewer than limit, we’re done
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

        // on initial load failure, clear
        if (!append) setConnections([]);
      } finally {
        setLoading(false);
      }
    },
    [user, authLoading, navigate, limit, mergeDedupeById]
  );

  // initial load / user change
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

  // infinite scroll sentinel
  const { sentinelRef } = useInfiniteScroll({
    onLoadMore: loadNextPage,
    enabled: initialLoaded && hasMore && !loading,
    rootMargin: '600px 0px',
    threshold: 0.01
  });

  // Optional: cache-bust avatar URLs (keeps existing behavior, but done once via memo)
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
      // re-probe self key when opening composer (handles recent key generation)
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

        // ✅ refresh paged list cleanly
        resetPagination();
        fetchConnectionsPage({ nextPage: 1, append: false });
      } catch (err) {
        toast.error(`Failed to remove connection: ${err?.message}`, { containerId: 'root-toaster' });
        console.error(err);
      }
    },
    [resetPagination, fetchConnectionsPage]
  );

  // 🔘 Generate/publish my E2EE key on demand (same UX as Inbox)
  const handleGenerateKey = useCallback(async () => {
    if (!user?.id) {
      toast.error('Please log in first.', { containerId: 'root-toaster' });
      return;
    }
    if (isKeyBusy) return;

    setIsKeyBusy(true);
    try {
      await ensureMessagingKey(user); // create/store locally + publish
      await probeSelfKey();           // verify + capture keyId
      toast.success('E2EE enabled on this device.', { containerId: 'root-toaster' });
    } catch (e) {
      console.error('E2EE setup failed:', e);
      toast.error(e?.message || 'E2EE setup failed.', { containerId: 'root-toaster' });
    } finally {
      setIsKeyBusy(false);
    }
  }, [user, isKeyBusy, probeSelfKey]);

  // ✉️ E2EE send with stale-key auto-retry (senderKeyId is optional)
  const sendE2EE = useCallback(
    async (recipientId, content) => {
      // Make sure our public key is published (idempotent; won’t re-prompt if already set)
      try {
        await ensureMessagingKey(user);
      } catch (_) {}
      await probeSelfKey(); // update myActiveKeyId in case we just published

      // 1) fetch freshest recipient key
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
            // senderKeyId is nice-to-have for audits; not required by server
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
      // If we somehow still have no published key, encourage the user once here.
      if (!selfE2EEReady) {
        // Try to self-heal:
        try {
          await handleGenerateKey();
        } catch {}

        // Re-check:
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
    connections: renderedConnections, // ✅ now returns cache-busted list
    cacheBustValues,

    // pagination state (handy for footer UI)
    page,
    limit,
    hasMore,
    sentinelRef,

    // ui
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

    // setters
    setMessage,

    // handlers
    handleViewProfile,
    handleOpenSendMessageModal,
    handleCloseModal,
    handleSendMessage,
    handleToggleMenu,
    handleRemoveConnection,
    handleGenerateKey
  };
}
