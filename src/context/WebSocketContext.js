// src/context/WebSocketContext.js
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AuthContext } from './AuthContext';
import { apiFetch } from '../utils/api';
import { extractFeedItems } from '../utils/feedResponse';
import { resolveWebSocketBase } from '../utils/runtimeConfig';

// ✅ replace react-toastify usage with your centralized notifier.
import { notify } from '../ui/toast';

export const WebSocketContext = createContext(null);

export const WebSocketProvider = ({ children }) => {
  const websocketUrl = resolveWebSocketBase();

  /* persistent refs ------------------------------------------------------ */
  const wsRef = useRef(null);
  const messageQueueRef = useRef([]);
  const reconnectAttempts = useRef(0);
  const reconnectTimer = useRef(null);
  const lastNotificationSyncAtRef = useRef(0);

  /* react state ---------------------------------------------------------- */
  const [notifications, setNotifications] = useState([]);
  const [activities, setActivities] = useState([]);
  const [feedItems, setFeedItems] = useState([]);
  const [liveFeedItems, setLiveFeedItems] = useState([]);
  const [cacheBustValues, setCacheBustValues] = useState({});
  const [canvasOperations, setCanvasOperations] = useState({});
  const [blinkingUsers, setBlinkingUsers] = useState(new Set());
  const [error, setError] = useState(null);

  /* auth ----------------------------------------------------------------- */
  const { user, setUser } = useContext(AuthContext);
  const [currentUserId, setCurrentUserId] = useState(null);

  const normalizeTimestamp = useCallback((value) => {
    if (!value) return new Date().toLocaleString();
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString();
  }, []);

  const normalizeChatPayload = useCallback((payload = {}) => {
    const sender =
      payload.senderName ||
      payload.sender ||
      payload.senderEmail ||
      'someone';
    return {
      id: payload.id || Date.now(),
      sender,
      senderId: payload.senderId ?? null,
      content: payload.content || '',
      timestamp: payload.timestamp || new Date().toISOString(),
    };
  }, []);

  /* ───────────────────────── WS message handler ──────────────────────── */
  const handleWebSocketMessage = useCallback(
    (data) => {
      switch (data.type) {
        case 'direct_message':
        case 'new_message': {
          const p = normalizeChatPayload(data.payload || {});
          setNotifications((prev) => [
            {
              id: p.id,
              message: `${p.sender} sent you a message: ${p.content}`,
              timestamp: normalizeTimestamp(p.timestamp),
              read: false,
            },
            ...prev,
          ]);
          notify.info('ws-dm', `New Message from ${p.sender || 'someone'}`);
          if (p.senderId) {
            setBlinkingUsers((prev) => {
              const s = new Set(prev);
              s.add(p.senderId);
              return s;
            });
          }
          break;
        }

        case 'canvas_update': {
          const { roomId, payload, sender } = data;
          if (!roomId || !payload) {
            console.warn('canvas_update missing data:', data);
            break;
          }
          setCanvasOperations((prev) => ({
            ...prev,
            [roomId]: [...(prev[roomId] || []), { payload, sender }],
          }));
          break;
        }

        case 'connection_request': {
          const p = data.payload || {};
          const requester =
            String(p.requesterName || p.requesterUsername || '').trim() ||
            String(p.requesterEmail || '').trim() ||
            'someone';
          setNotifications((prev) => [
            {
              id: Date.now(),
              message: `New connection request from ${requester}`,
              timestamp: normalizeTimestamp(p.timestamp || new Date().toISOString()),
              read: false,
            },
            ...prev,
          ]);
          notify.info('ws-conn-req', 'New connection request received.');
          break;
        }

        case 'connection_removed': {
          const p = data.payload || {};
          setNotifications((prev) => [
            {
              id: Date.now(),
              message: `Your connection with ${p.removerEmail} was removed`,
              timestamp: normalizeTimestamp(p.timestamp || new Date().toISOString()),
              read: false,
            },
            ...prev,
          ]);
          notify.info('ws-conn-removed', 'A connection was removed.');
          break;
        }

        case 'broadcast': {
          const p = data.payload || {};
          const authorId = p.senderId ?? p.authorId;

          if (!authorId) {
            console.warn('broadcast payload missing author id:', p);
            break;
          }

          if (authorId === currentUserId) {
            setFeedItems((prev) => [p, ...prev]);
          } else {
            setLiveFeedItems((prev) => [p, ...prev]);
          }

          // Keep this subtle and not spammy:
          if (p.content) {
            notify.info('ws-broadcast', 'New broadcast received.');
          }
          break;
        }

        case 'activity_update':
          setActivities((prev) => [data.payload, ...prev]);
          break;

        case 'new_comment': {
          const { displayName, content, timestamp } = data.payload || {};
          setNotifications((prev) => [
            {
              id: data.payload?.id,
              message: `${displayName} commented: ${content}`,
              timestamp: normalizeTimestamp(timestamp),
              read: false,
            },
            ...prev,
          ]);
          notify.info('ws-comment', `New comment from ${displayName || 'someone'}`);
          break;
        }

        case 'new_notification': {
          const p = data.payload || {};
          setNotifications((prev) => [
            {
              id: p.id,
              title: p.title,
              message: p.message,
              timestamp: normalizeTimestamp(p.timestamp),
              read: p.read,
            },
            ...prev,
          ]);
          // Title-based, but still not too loud
          notify.info('ws-notif', p.title ? `New Notification: ${p.title}` : 'New notification.');
          break;
        }

        case 'update_user':
          if (data.payload?.user) setUser(data.payload.user);
          break;

        case 'avatar_update':
          setCacheBustValues((p) => ({
            ...p,
            [data.payload.userId]: data.payload.cacheBustValue,
          }));
          break;

        case 'media_job.updated':
          window.dispatchEvent(
            new CustomEvent('ghostcache:media-job', { detail: data.payload || {} })
          );
          if (data.payload?.status === 'failed') {
            notify.error('media-job-failed', 'Media processing failed. You can retry the upload.');
          }
          break;

        default:
          console.warn('WebSocketContext: Unhandled message:', data.type);
      }
    },
    [normalizeChatPayload, normalizeTimestamp, setUser, currentUserId]
  );

  const refreshNotifications = useCallback(async () => {
    const n = await apiFetch('notifications?limit=100');
    setNotifications(
      (n || []).map((notif) => ({
        id: notif.id,
        title: notif.title,
        message: notif.message,
        timestamp: normalizeTimestamp(notif.timestamp),
        read: !!notif.read,
      }))
    );
    lastNotificationSyncAtRef.current = Date.now();
  }, [normalizeTimestamp]);

  /* ───────────────────────── initial fetch helpers ───────────────────── */
  const fetchInitialData = useCallback(async () => {
    const [notificationResult, activitiesResult, feedResult, liveFeedResult] =
      await Promise.allSettled([
        refreshNotifications(),
        apiFetch('activities'),
        apiFetch('feed', { cache: 'no-store' }),
        apiFetch('live-feed', { cache: 'no-store' }),
      ]);
    if (activitiesResult.status === 'fulfilled') setActivities(activitiesResult.value);
    if (feedResult.status === 'fulfilled') setFeedItems(extractFeedItems(feedResult.value));
    if (liveFeedResult.status === 'fulfilled') {
      setLiveFeedItems(extractFeedItems(liveFeedResult.value));
    }
    if (
      notificationResult.status === 'rejected' ||
      activitiesResult.status === 'rejected' ||
      feedResult.status === 'rejected' ||
      liveFeedResult.status === 'rejected'
    ) {
      notify.error('ws-init-failed', 'Failed to load initial data.');
    }
  }, [refreshNotifications]);

  /* ───────────────────── establish / maintain WebSocket ──────────────── */
  const establishWebSocketConnection = useCallback(() => {
    if (!currentUserId) return;

    const socket = new WebSocket(`${websocketUrl}?userId=${currentUserId}`);
    wsRef.current = socket;

    socket.onopen = () => {
      reconnectAttempts.current = 0;
      messageQueueRef.current.forEach((m) => socket.send(JSON.stringify(m)));
      messageQueueRef.current = [];
      setError(null);
      // Pull missed notifications only when the initial/recent sync is stale.
      if (Date.now() - lastNotificationSyncAtRef.current > 60_000) {
        refreshNotifications().catch(() => {});
      }
      // Optional: only if you want a “heartbeat” toast (usually I’d keep this off)
      // notify.info('ws-connected', 'Real-time connection established.');
    };

    socket.onmessage = (e) => {
      try {
        handleWebSocketMessage(JSON.parse(e.data));
      } catch (err) {
        console.error('WS parse error:', err);
      }
    };

    socket.onerror = (e) => console.error('WebSocket error:', e);

    socket.onclose = () => {
      if (reconnectAttempts.current < 10 && currentUserId) {
        const ms = 5000 * 2 ** reconnectAttempts.current++;
        reconnectTimer.current = setTimeout(establishWebSocketConnection, ms);
      } else if (currentUserId) {
        setError('Could not reconnect to WebSocket.');
        notify.error('ws-reconnect-failed', 'Unable to maintain real-time connection.');
      }
    };
  }, [currentUserId, handleWebSocketMessage, websocketUrl, refreshNotifications]);

  /* ───────────────────── sync currentUserId from auth ────────────────── */
  useEffect(() => {
    setCurrentUserId(user?.id ?? null);
  }, [user]);

  /* ───────────────────── initialise each time user changes ───────────── */
  useEffect(() => {
    if (!currentUserId) return;

    // Reset all per-user state
    setFeedItems([]);
    setActivities([]);
    setNotifications([]);
    setLiveFeedItems([]);
    setCanvasOperations({});
    setBlinkingUsers(new Set());
    setError(null);

    wsRef.current?.close();
    messageQueueRef.current = [];
    reconnectAttempts.current = 0;

    (async () => {
      await fetchInitialData();
      establishWebSocketConnection();
    })();

    return () => {
      wsRef.current?.close();
      clearTimeout(reconnectTimer.current);
    };
  }, [currentUserId, establishWebSocketConnection, fetchInitialData]);

  useEffect(() => {
    if (!currentUserId) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        if (Date.now() - lastNotificationSyncAtRef.current > 60_000) {
          refreshNotifications().catch(() => {});
        }
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [currentUserId, refreshNotifications]);

  useEffect(() => {
    if (!currentUserId) return;
    const id = window.setInterval(() => {
      // Fallback for notifications inserted by asynchronous workers that do not
      // publish through this process's WebSocket gateway.
      if (document.visibilityState === 'visible') {
        refreshNotifications().catch(() => {});
      }
    }, 300_000);
    return () => window.clearInterval(id);
  }, [currentUserId, refreshNotifications]);

  /* ───────────────────── helpers for outgoing messages ───────────────── */
  const sendMessage = useCallback((msg) => {
    const str = JSON.stringify(msg);
    if (wsRef.current?.readyState === WebSocket.OPEN) wsRef.current.send(str);
    else messageQueueRef.current.push(msg);
  }, []);

  const sendAvatarUpdate = useCallback(
    (cacheBustValue) => currentUserId && sendMessage({ type: 'avatar_update', cacheBustValue }),
    [currentUserId, sendMessage]
  );

  const removeBlinkingUser = useCallback((userId) => {
    setBlinkingUsers((prev) => {
      const s = new Set(prev);
      s.delete(userId);
      return s;
    });
  }, []);

  /* ───────────────────── expose context to children ──────────────────── */
  const contextValue = useMemo(
    () => ({
      wsRef,
      sendMessage,
      sendAvatarUpdate,
      notifications,
      setNotifications,
      activities,
      setActivities,
      feedItems,
      setFeedItems,
      liveFeedItems,
      setLiveFeedItems,
      currentUserId,
      setCurrentUserId,
      error,
      cacheBustValues,
      canvasOperations,
      blinkingUsers,
      removeBlinkingUser,
    }),
    [
      notifications,
      activities,
      feedItems,
      liveFeedItems,
      currentUserId,
      error,
      cacheBustValues,
      sendMessage,
      sendAvatarUpdate,
      canvasOperations,
      blinkingUsers,
      removeBlinkingUser,
    ]
  );

  return (
    <WebSocketContext.Provider value={contextValue}>
      {children}
    </WebSocketContext.Provider>
  );
};
