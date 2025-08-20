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
import { AuthContext }   from './AuthContext';
import { apiFetch }      from '../utils/api';
import { toast }         from 'react-toastify';

export const WebSocketContext = createContext(null);

export const WebSocketProvider = ({ children }) => {
  const websocketUrl          = process.env.REACT_APP_WEBSOCKET_URL;

  /* persistent refs ------------------------------------------------------ */
  const wsRef                 = useRef(null);
  const messageQueueRef       = useRef([]);
  const reconnectAttempts     = useRef(0);
  const reconnectTimer        = useRef(null);

  /* react state ---------------------------------------------------------- */
  const [notifications,   setNotifications]  = useState([]);
  const [activities,      setActivities]     = useState([]);
  const [feedItems,       setFeedItems]      = useState([]);
  const [liveFeedItems,   setLiveFeedItems]  = useState([]);
  const [cacheBustValues, setCacheBustValues]= useState({});
  const [canvasOperations,setCanvasOperations]= useState({});
  const [blinkingUsers,   setBlinkingUsers]  = useState(new Set());
  const [error,           setError]          = useState(null);

  /* auth ----------------------------------------------------------------- */
  const { user, setUser }  = useContext(AuthContext);
  const [currentUserId, setCurrentUserId] = useState(null);

  /* ───────────────────────── WS message handler ──────────────────────── */
  const handleWebSocketMessage = useCallback((data) => {
    switch (data.type) {
      case 'direct_message':
        setNotifications(prev => [{
          id: data.payload.id,
          message: `${data.payload.sender} sent you a message: ${data.payload.content}`,
          timestamp: new Date(data.payload.timestamp).toLocaleString(),
          read: false,
        }, ...prev]);
        toast.info(`New Message from ${data.payload.sender}`);
        break;

      case 'new_message': {
        const msg = data.payload;
        setNotifications(prev => [{
          id: msg.id || Date.now(),
          message: `${msg.senderEmail} says: ${msg.content}`,
          timestamp: new Date(msg.timestamp).toLocaleString(),
          read: false,
        }, ...prev]);
        toast.info(`New message from ${msg.senderEmail}`);
        if (msg.senderId) setBlinkingUsers(prev => {
          const s = new Set(prev); s.add(msg.senderId); return s;
        });
        break;
      }

      case 'canvas_update': {
        const { roomId, payload, sender } = data;
        if (!roomId || !payload) {
          console.warn('canvas_update missing data:', data);
          break;
        }
        setCanvasOperations(prev => ({
          ...prev,
          [roomId]: [...(prev[roomId] || []), { payload, sender }]
        }));
        break;
      }

      case 'connection_request':
        setNotifications(prev => [{
          id: Date.now(),
          message: `New connection request from ${data.payload.requesterEmail}`,
          timestamp: new Date().toLocaleString(),
          read: false,
        }, ...prev]);
        break;

      case 'connection_removed':
        setNotifications(prev => [{
          id: Date.now(),
          message: `Your connection with ${data.payload.removerEmail} was removed`,
          timestamp: new Date().toLocaleString(),
          read: false,
        }, ...prev]);
        break;

        case 'broadcast': {
          const p = data.payload || {};
          // Handle both shapes:
          const authorId = p.senderId ?? p.authorId;
        
          if (!authorId) {
            console.warn('broadcast payload missing author id:', p);
            break;
          }
        
          // If it's my own post -> regular feed; otherwise -> live feed
          if (authorId === currentUserId) {
            setFeedItems(prev => [p, ...prev]);
          } else {
            setLiveFeedItems(prev => [p, ...prev]);
          }
        
          // Optional toast, adjust to taste
          if (p.content) {
            toast.info(`Broadcast: ${p.content}`);
          }
          break;
        }
        

      case 'activity_update':
        setActivities(prev => [data.payload, ...prev]);
        break;

      case 'new_comment': {
        const { displayName, content, timestamp } = data.payload;
      
        setNotifications(prev => [{
          id: data.payload.id,
          message: `${displayName} commented: ${content}`,
          timestamp: new Date(timestamp).toLocaleString(),
          read: false,
        }, ...prev]);
      
        toast.info(`New Comment from ${displayName}`);
        break;
      }

      case 'new_notification':
        setNotifications(prev => [{
          id: data.payload.id,
          title: data.payload.title,
          message: data.payload.message,
          timestamp: new Date(data.payload.timestamp).toLocaleString(),
          read: data.payload.read,
        }, ...prev]);
        toast.info(`New Notification: ${data.payload.title}`);
        break;

      case 'update_user':
        if (data.payload?.user) setUser(data.payload.user);
        break;

      case 'avatar_update':
        setCacheBustValues(p => ({ ...p, [data.payload.userId]: data.payload.cacheBustValue }));
        break;

      default:
        console.warn('WebSocketContext: Unhandled message:', data.type);
    }
  }, [setUser]);

  /* ───────────────────────── initial fetch helpers ───────────────────── */
  const fetchInitialData = useCallback(async () => {
    try {
      const n = await apiFetch('notifications');
      setNotifications(n.map(notif => ({
        id: notif.id,
        title: notif.title,
        message: notif.message,
        timestamp: new Date(notif.timestamp).toLocaleString(),
        read: notif.read,
      })));

      setActivities(await apiFetch('activities'));
      const feedResp      = await apiFetch('feed');
      const liveFeedResp  = await apiFetch('live-feed');

      const feedArr     = Array.isArray(feedResp)     ? feedResp     : (feedResp?.items || feedResp?.feedItems || []);
      const liveFeedArr = Array.isArray(liveFeedResp) ? liveFeedResp : (liveFeedResp?.items || liveFeedResp?.feedItems || []);

      setFeedItems(feedArr);
      setLiveFeedItems(liveFeedArr);

    } catch {
      toast.error('Failed to load initial data.');
    }
  }, []);

  /* ───────────────────── establish / maintain WebSocket ──────────────── */
  const establishWebSocketConnection = useCallback(() => {
    if (!currentUserId) return;

    const socket = new WebSocket(`${websocketUrl}?userId=${currentUserId}`);
    wsRef.current = socket;

    socket.onopen = () => {
      reconnectAttempts.current = 0;
      messageQueueRef.current.forEach(m => socket.send(JSON.stringify(m)));
      messageQueueRef.current = [];
    };

    socket.onmessage = e => {
      try { handleWebSocketMessage(JSON.parse(e.data)); }
      catch (err) { console.error('WS parse error:', err); }
    };

    socket.onerror = e => console.error('WebSocket error:', e);

    socket.onclose = () => {
      if (reconnectAttempts.current < 10 && currentUserId) {
        const ms = 5000 * 2 ** reconnectAttempts.current++;
        reconnectTimer.current = setTimeout(establishWebSocketConnection, ms);
      } else if (currentUserId) {
        setError('Could not reconnect to WebSocket.');
        toast.error('Unable to maintain real-time connection.');
      }
    };
  }, [currentUserId, handleWebSocketMessage, websocketUrl]);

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

    // Close any existing socket before opening a new one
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

  /* ───────────────────── helpers for outgoing messages ───────────────── */
  const sendMessage = useCallback((msg) => {
    const str = JSON.stringify(msg);
    if (wsRef.current?.readyState === WebSocket.OPEN) wsRef.current.send(str);
    else messageQueueRef.current.push(msg);
  }, []);

  const sendAvatarUpdate = useCallback(
    cacheBustValue => currentUserId && sendMessage({ type: 'avatar_update', cacheBustValue }),
    [currentUserId, sendMessage]
  );

  const removeBlinkingUser = useCallback(userId => {
    setBlinkingUsers(prev => {
      const s = new Set(prev); s.delete(userId); return s;
    });
  }, []);

  /* ───────────────────── expose context to children ──────────────────── */
  const contextValue = useMemo(() => ({
    wsRef,
    sendMessage,
    sendAvatarUpdate,
    notifications,     setNotifications,
    activities,        setActivities,
    feedItems,         setFeedItems,
    liveFeedItems,     setLiveFeedItems,
    currentUserId,     setCurrentUserId,
    error,
    cacheBustValues,
    canvasOperations,
    blinkingUsers,
    removeBlinkingUser,
  }), [
    notifications, activities, feedItems, liveFeedItems,
    currentUserId, error, cacheBustValues,
    sendMessage, sendAvatarUpdate, canvasOperations,
    blinkingUsers, removeBlinkingUser,
  ]);

  return (
    <WebSocketContext.Provider value={contextValue}>
      {children}
    </WebSocketContext.Provider>
  );
};
