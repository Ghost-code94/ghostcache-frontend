import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

// Expect REACT_APP_WEBSOCKET_URL to be something like: wss://your-host/ws
// We'll derive the per-map url as `${WS_BASE}/maps/${mapId}?clientId=${...}`
const WS_BASE = process.env.REACT_APP_WEBSOCKET_URL;

export function useMindMapSocket(mapId) {
  const [status, setStatus] = useState('idle');        // idle | connecting | open | closed
  const [peers, setPeers]   = useState([]);            // [{clientId,userId,email,name}]
  const [nodes, setNodes]   = useState([]);
  const [edges, setEdges]   = useState([]);

  const wsRef      = useRef(null);
  const clientId   = useRef(`${Math.random().toString(36).slice(2)}-${Date.now()}`);
  const reconnect  = useRef({ attempts: 0, timer: null });

  // ──────────────────────────────────────────────────────────────────────
  // connect / reconnect when mapId changes
  // ──────────────────────────────────────────────────────────────────────
  useEffect(() => {
    // close previous
    if (wsRef.current) {
      try { wsRef.current.close(); } catch {}
      wsRef.current = null;
    }
    setPeers([]);
    if (!mapId || !WS_BASE) { setStatus('idle'); return; }

    const url = `${WS_BASE.replace(/\/$/, '')}/maps/${encodeURIComponent(mapId)}?clientId=${encodeURIComponent(clientId.current)}`;
    setStatus('connecting');

    const socket = new WebSocket(url);
    wsRef.current = socket;

    socket.onopen = () => {
      reconnect.current.attempts = 0;
      setStatus('open');
    };

    socket.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        switch (msg.type) {
          case 'init': {
            const map = msg.payload?.map || {};
            const p   = msg.payload?.peers || [];
            setPeers(p);
            setNodes(Array.isArray(map.nodes) ? map.nodes : []);
            setEdges(Array.isArray(map.edges) ? map.edges : []);
            break;
          }
          case 'presence': {
            const { action, peer } = msg.payload || {};
            if (!peer?.clientId) break;
            setPeers(prev => {
              const exists = prev.some(x => x.clientId === peer.clientId);
              if (action === 'join') return exists ? prev : [...prev, peer];
              if (action === 'leave') return prev.filter(x => x.clientId !== peer.clientId);
              return prev;
            });
            break;
          }
          case 'cursor': {
            // If you want remote cursors, forward to your canvas layer here.
            // msg.payload: { x,y, userId, clientId, ... }
            break;
          }
          case 'op': {
            const { kind } = msg.payload || {};
            if (kind === 'node.added') {
              const { node } = msg.payload;
              if (node?.id != null) {
                setNodes(prev => {
                  if (prev.some(n => n.id === node.id)) return prev;
                  return [...prev, node];
                });
              }
            } else if (kind === 'node.updated') {
              const { node } = msg.payload;
              if (node?.id != null) {
                setNodes(prev => prev.map(n => (n.id === node.id ? node : n)));
              }
            } else if (kind === 'node.deleted') {
              const { id } = msg.payload || {};
              if (id != null) {
                setNodes(prev => prev.filter(n => n.id !== id));
                setEdges(prev => prev.filter(e => e.fromId !== id && e.toId !== id));
              }
            } else if (kind === 'edge.added') {
              const { edge } = msg.payload;
              if (edge?.id != null) {
                setEdges(prev => {
                  const dup = prev.some(e =>
                    (e.fromId === edge.fromId && e.toId === edge.toId) ||
                    (e.fromId === edge.toId   && e.toId === edge.fromId)
                  );
                  return dup ? prev : [...prev, edge];
                });
              }
            } else if (kind === 'edge.deleted') {
              const { id } = msg.payload || {};
              if (id != null) setEdges(prev => prev.filter(e => e.id !== id));
            }
            break;
          }
          case 'ack': {
            // Only needed if you do optimistic creates with temp ids.
            // Shape: { payload: { clientTempId, serverId } } or edge.exists / edge.added
            // We don’t need it in this hook because we let the server broadcast the final entity,
            // but you can handle temp id remapping here if you use local optimistic nodes.
            break;
          }
          case 'error': {
            console.warn('MindMap WS error:', msg.message || msg);
            break;
          }
          default:
            // ignore
            break;
        }
      } catch (e) {
        console.error('MindMap WS parse error:', e);
      }
    };

    socket.onerror = (e) => {
      console.error('MindMap WS error', e);
    };

    socket.onclose = () => {
      setStatus('closed');
      if (!mapId) return; // no reconnect when map closed
      // simple capped backoff
      const n = Math.min(8, reconnect.current.attempts++);
      const ms = 500 * Math.pow(2, n);
      reconnect.current.timer = setTimeout(() => {
        // force re-run effect by bumping a dummy param? We simply recreate by setting wsRef null and calling the effect body:
        // The effect dependencies include mapId only, so we “manually” reconnect:
        const evt = new Event('manual-reconnect'); // no-op, just clarity
        window.dispatchEvent(evt);
        // re-run logic:
        if (wsRef.current) try { wsRef.current.close(); } catch {}
        wsRef.current = null;
        // create a new WebSocket
        const retry = new WebSocket(url);
        wsRef.current = retry;
        retry.onopen = socket.onopen;
        retry.onmessage = socket.onmessage;
        retry.onerror = socket.onerror;
        retry.onclose = socket.onclose;
      }, ms);
    };

    return () => {
      clearTimeout(reconnect.current.timer);
      try { socket.close(); } catch {}
      wsRef.current = null;
      setStatus('closed');
    };
  }, [mapId]);

  // ──────────────────────────────────────────────────────────────────────
  // outgoing helpers (send ops & cursor)
  // ──────────────────────────────────────────────────────────────────────
  const sendJson = useCallback((obj) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(obj));
    }
  }, []);

  const sendCursor = useCallback((payload) => {
    // payload: { x, y } etc.
    if (!mapId) return;
    sendJson({ type: 'cursor', mapId, payload });
  }, [mapId, sendJson]);

  // WS-first ops
  const addNode = useCallback((payload /* { text, x, y, parentId? } */) => {
    if (!mapId) return;
    sendJson({
      type: 'op',
      mapId,
      opId: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      payload: { kind: 'node.add', ...payload }
    });
  }, [mapId, sendJson]);

  const updateNode = useCallback((id, patch) => {
    if (!mapId) return;
    sendJson({
      type: 'op',
      mapId,
      opId: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      payload: { kind: 'node.update', id, ...patch }
    });
  }, [mapId, sendJson]);

  const deleteNode = useCallback((id) => {
    if (!mapId) return;
    sendJson({
      type: 'op',
      mapId,
      opId: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      payload: { kind: 'node.delete', id }
    });
  }, [mapId, sendJson]);

  const addEdge = useCallback(({ fromId, toId }) => {
    if (!mapId) return;
    if (fromId === toId) return;
    sendJson({
      type: 'op',
      mapId,
      opId: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      payload: { kind: 'edge.add', fromId, toId }
    });
  }, [mapId, sendJson]);

  const deleteEdge = useCallback((id) => {
    if (!mapId) return;
    sendJson({
      type: 'op',
      mapId,
      opId: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      payload: { kind: 'edge.delete', id }
    });
  }, [mapId, sendJson]);

  return useMemo(() => ({
    status, peers,
    nodes, setNodes,
    edges, setEdges,
    sendCursor,
    addNode, updateNode, deleteNode, addEdge, deleteEdge,
  }), [
    status, peers, nodes, edges,
    sendCursor, addNode, updateNode, deleteNode, addEdge, deleteEdge,
  ]);
}
