// useMindMapSocket.js
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

// Expect REACT_APP_WEBSOCKET_URL to be something like: wss://your-host/ws
// We'll derive the per-map url as `${WS_BASE}/maps/${mapId}?clientId=${...}`
function resolveWebSocketBase(raw, apiRaw) {
  const fallbackOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost';

  try {
    const wsValue = String(raw || '').trim();
    const apiValue = String(apiRaw || '').trim();
    const value = wsValue || apiValue || '/ws';
    const u = new URL(value || '/ws', fallbackOrigin);
    if (u.protocol === 'http:') u.protocol = 'ws:';
    if (u.protocol === 'https:') u.protocol = 'wss:';
    if (!u.pathname || u.pathname === '/' || /\/dashboard\/?$/i.test(u.pathname)) {
      u.pathname = '/ws';
    }
    if (!/\/ws(\/|$)/i.test(u.pathname)) {
      u.pathname = '/ws';
    }
    u.search = '';
    u.hash = '';
    return u.toString().replace(/\/$/, '');
  } catch {
    return 'ws://localhost/ws';
  }
}

const WS_BASE = resolveWebSocketBase(
  import.meta.env.REACT_APP_WEBSOCKET_URL,
  import.meta.env.REACT_APP_API_URL
);

export function useMindMapSocket(mapId) {
  const [status, setStatus] = useState('idle');        // idle | connecting | open | closed
  const [peers, setPeers]   = useState([]);            // [{clientId,userId,email,name}]
  const [nodes, setNodes]   = useState([]);
  const [edges, setEdges]   = useState([]);

  const wsRef              = useRef(null);
  const heartbeatRef       = useRef(null);
  const reconnect          = useRef({ attempts: 0, timer: null });
  const noReconnectRef     = useRef(false); // server- or error-driven terminal guard
  const intentionalCloseRef= useRef(false); // **new**: client-initiated closes
  const userCountsRef      = useRef(new Map()); // userId -> connection count across tabs/sessions

  // ──────────────────────────────────────────────────────────────────────
  // Per-map clientId (prevents cross-map collision/eviction on the server)
  // ──────────────────────────────────────────────────────────────────────

  // Stable browser id for this tab/session
  const browserIdRef = useRef(null);
  if (!browserIdRef.current) {
    const BKEY = 'mm:browserId';
    let existing = null;
    try { existing = sessionStorage.getItem(BKEY); } catch {}
    const gen = () =>
      (typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Math.random().toString(36).slice(2)}-${Date.now()}`);
    browserIdRef.current = existing || gen();
    try { sessionStorage.setItem(BKEY, browserIdRef.current); } catch {}
  }

  // A clientId scoped to the current mapId
  const clientId = useRef('');
  const lastClientForMapRef = useRef(null);

  // Ensure we have a per-map clientId as early as possible (also re-ensured in effect)
  if (mapId && lastClientForMapRef.current !== mapId) {
    const KEY = `mm:clientId:${mapId}`;
    let existing = null;
    try { existing = sessionStorage.getItem(KEY); } catch {}
    const gen = () => `${browserIdRef.current}@map:${mapId}`;
    clientId.current = existing || gen();
    try { sessionStorage.setItem(KEY, clientId.current); } catch {}
    lastClientForMapRef.current = mapId;
  }

  // ──────────────────────────────────────────────────────────────────────
  // Optimistic state bookkeeping
  // ──────────────────────────────────────────────────────────────────────
  const tempIdSeq  = useRef(0);
  const tempIdMap  = useRef(new Map());      // clientTempId -> serverId
  const pendingOps = useRef(new Map());      // opId -> { kind, data..., rollback? }

  const makeTempId = (prefix) => `tmp:${prefix}:${clientId.current}:${++tempIdSeq.current}`;

  const replaceIdsInEdges = (arr, fromTemp, toReal) =>
    arr.map(e => ({
      ...e,
      fromId: e.fromId === fromTemp ? toReal : e.fromId,
      toId:   e.toId   === fromTemp ? toReal : e.toId,
    }));

  const sendJson = useCallback((obj) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(obj));
    }
  }, []);

  // Helper: decide whether a server error/close reason is terminal
  const isTerminalReason = (reason = '') => {
    const r = (reason || '').toLowerCase();
    return (
      r.includes('map deleted') ||
      r.includes('forbidden') ||
      r.includes('not found') ||
      r.includes('invalid map') ||
      r.includes('cannot load map') ||
      r.includes('unauthorized') ||
      r.includes('duplicate') ||        // server duplicate eviction
      r.includes('unmount') ||          // **new**: client intentional
      r.includes('map switch') ||       // **new**: client intentional
      r.includes('page hide')           // **new**: client intentional
    );
  };
  const isTerminalCode = (code) => {
    // 1008 = POLICY_VIOLATION, 1003 = CANNOT_ACCEPT
    return code === 1008 || code === 1003;
  };

  // Presence helpers: dedupe by userId while counting multiple clientIds
  const upsertPeerByUser = (list, peer) => {
    const i = list.findIndex(p => p.userId === peer.userId);
    if (i === -1) return [...list, peer];
    const next = list.slice();
    next[i] = { ...next[i], ...peer };
    return next;
  };

  // ──────────────────────────────────────────────────────────────────────
  // connect / reconnect when mapId changes
  // ──────────────────────────────────────────────────────────────────────
  useEffect(() => {
    // Regenerate/ensure per-map clientId (in case mapId just changed)
    if (mapId) {
      const KEY = `mm:clientId:${mapId}`;
      let existing = null;
      try { existing = sessionStorage.getItem(KEY); } catch {}
      const gen = () => `${browserIdRef.current}@map:${mapId}`;
      clientId.current = existing || gen();
      try { sessionStorage.setItem(KEY, clientId.current); } catch {}
      lastClientForMapRef.current = mapId;
    } else {
      clientId.current = '';
      lastClientForMapRef.current = null;
    }

    // Close previous socket intentionally (map change)
    if (wsRef.current) {
      intentionalCloseRef.current = true; // **mark** to skip reconnect
      try { wsRef.current.close(1000, 'map switch'); } catch {}
      wsRef.current = null;
    }

    // reset presence and terminal guard on map switch
    setPeers([]);
    userCountsRef.current.clear();
    noReconnectRef.current = false;

    if (!mapId || !WS_BASE) { setStatus('idle'); return; }

    const base = WS_BASE.replace(/\/$/, '');
    const url =
      `${base}/maps/${encodeURIComponent(mapId)}?clientId=${encodeURIComponent(clientId.current)}`;
    setStatus('connecting');

    const socket = new WebSocket(url);
    wsRef.current = socket;

    // heartbeat: send {"type":"ping"} every 25s while open
    const startHeartbeat = () => {
      if (heartbeatRef.current) return;
      heartbeatRef.current = setInterval(() => {
        try {
          if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send('{"type":"ping"}');
          }
        } catch {}
      }, 25000);
    };
    const stopHeartbeat = () => {
      if (heartbeatRef.current) {
        clearInterval(heartbeatRef.current);
        heartbeatRef.current = null;
      }
    };

    socket.onopen = () => {
      reconnect.current.attempts = 0;
      // any pending "intentional" flag was for the previous socket; clear it
      intentionalCloseRef.current = false;
      setStatus('open');
      startHeartbeat();
    };

    socket.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        switch (msg.type) {
          case 'init': {
            const map = msg.payload?.map || {};
            const p   = msg.payload?.peers || [];

            // rebuild user counts and dedup peers by userId
            userCountsRef.current.clear();
            for (const peer of p) {
              if (peer?.userId == null) continue;
              userCountsRef.current.set(peer.userId, 1 + (userCountsRef.current.get(peer.userId) || 0));
            }
            // keep a single representative per userId
            const uniqueByUser = [];
            const seen = new Set();
            for (const peer of p) {
              if (peer?.userId == null) continue;
              if (!seen.has(peer.userId)) {
                seen.add(peer.userId);
                uniqueByUser.push(peer);
              }
            }
            setPeers(uniqueByUser);

            const serverNodes = Array.isArray(map.nodes) ? map.nodes : [];
            const serverEdges = Array.isArray(map.edges) ? map.edges : [];

            // Re-apply still-pending optimistic items that the server doesn't yet have
            setNodes(prev => {
              const pendingOnly = prev.filter(n =>
                n._pending &&
                !serverNodes.some(s =>
                  s.id === n.id || s.id === tempIdMap.current.get(n.id)
                )
              );
              return [...serverNodes, ...pendingOnly];
            });
            setEdges(prev => {
              const pendingOnly = prev.filter(e =>
                e._pending && !serverEdges.some(s => s.id === e.id)
              );
              return [...serverEdges, ...pendingOnly];
            });
            break;
          }

          case 'presence': {
            const { action, peer } = msg.payload || {};
            if (!peer?.userId) break;

            setPeers(prev => {
              const counts = userCountsRef.current;
              const cur = counts.get(peer.userId) || 0;

              if (action === 'join') {
                counts.set(peer.userId, cur + 1);
                return upsertPeerByUser(prev, peer);
              }
              if (action === 'leave') {
                if (cur <= 1) {
                  counts.delete(peer.userId);
                  return prev.filter(x => x.userId !== peer.userId);
                }
                counts.set(peer.userId, cur - 1);
                return prev; // still present via another client
              }
              return prev;
            });
            break;
          }

          case 'cursor': {
            // Hook exposes sendCursor; actual rendering is up to canvas layer.
            break;
          }

          case 'ack': {
            const a = msg.payload || {};
            const ackOpId = a.opId || msg.opId;
            const rec = ackOpId ? pendingOps.current.get(ackOpId) : null;
            const kind = a.kind || rec?.kind;

            if (rec && a.ok === false) {
              // failure -> rollback
              rec.rollback?.();
              if (ackOpId) pendingOps.current.delete(ackOpId);
              break;
            }

            if (kind === 'node.add' && a.clientTempId && Number.isInteger(a.serverId)) {
              tempIdMap.current.set(a.clientTempId, a.serverId);
              // swap temp node id -> real id
              setNodes(prev => prev.map(n => n.id === a.clientTempId ? { ...n, id: a.serverId, _pending: false } : n));
              // update edges that reference the temp node id
              setEdges(prev => replaceIdsInEdges(prev, a.clientTempId, a.serverId));
            } else if (kind === 'edge.add') {
              if (a.clientTempId && Number.isInteger(a.serverId)) {
                setEdges(prev => prev.map(e => e.id === a.clientTempId ? { ...e, id: a.serverId, _pending: false } : e));
              } else if (a.edge?.id != null && rec?.clientTempId) {
                setEdges(prev => prev.map(e => e.id === rec.clientTempId ? { ...a.edge, _pending: false } : e));
              }
            } else if (kind === 'edge.exists') {
              if (rec?.clientTempId) {
                setEdges(prev => prev.filter(e => e.id !== rec.clientTempId));
              }
              if (a.edge?.id != null) {
                setEdges(prev => {
                  const dup = prev.some(e => e.id === a.edge.id);
                  return dup ? prev : [...prev, { ...a.edge, _pending: false }];
                });
              }
            } else if (kind === 'node.update' && rec?.id != null) {
              setNodes(prev => prev.map(n => n.id === rec.id ? { ...n, _pending: false } : n));
            } else if (kind === 'edge.delete' && rec?.id != null) {
              setEdges(prev => prev.filter(e => e.id !== rec.id));
            } // node.delete needs no change (already removed)

            if (ackOpId) pendingOps.current.delete(ackOpId);
            break;
          }

          case 'op': {
            const { kind } = msg.payload || {};
            if (kind === 'node.added') {
              const { node } = msg.payload || {};
              if (node?.id != null) {
                setNodes(prev => {
                  const i = prev.findIndex(n => n.id === node.id);
                  if (i !== -1) {
                    const copy = prev.slice(); copy[i] = { ...copy[i], ...node, _pending: false };
                    return copy;
                  }
                  const j = prev.findIndex(n =>
                    n._pending &&
                    (n.text ?? '') === (node.text ?? '') &&
                    Math.abs((n.x ?? 0) - (node.x ?? 0)) < 1e-6 &&
                    Math.abs((n.y ?? 0) - (node.y ?? 0)) < 1e-6
                  );
                  if (j !== -1) {
                    const copy = prev.slice(); copy[j] = { ...node, _pending: false };
                    return copy;
                  }
                  return [...prev, { ...node, _pending: false }];
                });
              }
            } else if (kind === 'node.updated') {
              const { node } = msg.payload || {};
              if (node?.id != null) {
                setNodes(prev => prev.map(n => n.id === node.id ? { ...n, ...node, _pending: false } : n));
              }
            } else if (kind === 'node.deleted') {
              const { id } = msg.payload || {};
              if (id != null) {
                setNodes(prev => prev.filter(n => n.id !== id));
                setEdges(prev => prev.filter(e => e.fromId !== id && e.toId !== id));
              }
            } else if (kind === 'edge.added') {
              const { edge } = msg.payload || {};
              if (edge?.id != null) {
                setEdges(prev => {
                  const k = prev.findIndex(e =>
                    e._pending &&
                    ((e.fromId === edge.fromId && e.toId === edge.toId) ||
                     (e.fromId === edge.toId   && e.toId === edge.fromId))
                  );
                  if (k !== -1) {
                    const copy = prev.slice(); copy[k] = { ...edge, _pending: false }; return copy;
                  }
                  const dup = prev.some(e =>
                    (e.fromId === edge.fromId && e.toId === edge.toId) ||
                    (e.fromId === edge.toId   && e.toId === edge.fromId)
                  );
                  return dup ? prev : [...prev, { ...edge, _pending: false }];
                });
              }
            } else if (kind === 'edge.deleted') {
              const { id } = msg.payload || {};
              if (id != null) setEdges(prev => prev.filter(e => e.id !== id));
            }
            break;
          }

          case 'error': {
            const message = (msg.message || '').toString();
            if (isTerminalReason(message)) {
              noReconnectRef.current = true;
              intentionalCloseRef.current = true; // avoid reconnect from this close
              try { wsRef.current?.close(1000, 'terminal error'); } catch {}
            }
            console.warn('MindMap WS error:', message || msg);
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

    socket.onclose = (ev) => {
      stopHeartbeat();
      setStatus('closed');

      const reason = (ev?.reason || '');
      const code   = ev?.code;
      console.warn('MindMap WS closed', code, reason);

      // If this close was *intentional* (unmount/map switch/page hide), skip reconnect.
      if (intentionalCloseRef.current) {
        intentionalCloseRef.current = false;
        return;
      }

      // If user closed the map or we've been told not to reconnect, stop.
      if (!mapId) return;

      const terminal = noReconnectRef.current || isTerminalCode(code) || isTerminalReason(reason);
      if (terminal) return; // do not reconnect

      // simple capped backoff
      const n = Math.min(8, reconnect.current.attempts++);
      const ms = 500 * Math.pow(2, n);
      reconnect.current.timer = setTimeout(() => {
        if (wsRef.current) try { wsRef.current.close(); } catch {}
        wsRef.current = null;

        // rebuild URL with the per-map clientId (still in ref)
        const base = WS_BASE.replace(/\/$/, '');
        const url =
          `${base}/maps/${encodeURIComponent(mapId)}?clientId=${encodeURIComponent(clientId.current)}`;

        const retry = new WebSocket(url);
        wsRef.current = retry;
        retry.onopen = socket.onopen;
        retry.onmessage = socket.onmessage;
        retry.onerror = socket.onerror;
        retry.onclose = socket.onclose;
      }, ms);
    };

    // Close politely when tab is hidden/unloading to reduce ghost peers
    const tidyClose = () => {
      intentionalCloseRef.current = true; // **mark intentional**
      try { wsRef.current?.close(1000, 'page hide'); } catch {}
    };
    const onVis = () => { if (document.visibilityState === 'hidden') tidyClose(); };
    window.addEventListener('beforeunload', tidyClose);
    document.addEventListener('visibilitychange', onVis);

    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('beforeunload', tidyClose);
      clearTimeout(reconnect.current.timer);
      intentionalCloseRef.current = true; // **mark intentional unmount**
      try { socket.close(1000, 'unmount'); } catch {}
      stopHeartbeat();
      wsRef.current = null;
      setStatus('closed');
    };
  }, [mapId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ──────────────────────────────────────────────────────────────────────
  // outgoing helpers (send ops & cursor) — OPTIMISTIC
  // ──────────────────────────────────────────────────────────────────────
  const sendCursor = useCallback((payload) => {
    if (!mapId) return;
    sendJson({ type: 'cursor', mapId, payload });
  }, [mapId, sendJson]);

  // Optimistic create: temp id + pending, then remap on ack/op
  const addNode = useCallback((payload /* { text, x, y, parentId? } */) => {
    if (!mapId) return;
    const clientTempId = makeTempId('node');
    const opId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

    const optimistic = {
      id: clientTempId,
      text: payload?.text ?? 'New Node',
      x: Number.isFinite(payload?.x) ? payload.x : 0,
      y: Number.isFinite(payload?.y) ? payload.y : 0,
      parentId: payload?.parentId ?? null,
      _pending: true,
    };
    setNodes(prev => [...prev, optimistic]);

    pendingOps.current.set(opId, {
      kind: 'node.add',
      clientTempId,
      rollback: () => setNodes(prev => prev.filter(n => n.id !== clientTempId)),
    });

    sendJson({
      type: 'op',
      mapId,
      opId,
      payload: { kind: 'node.add', clientTempId, ...payload }
    });
  }, [mapId, sendJson]);

  const updateNode = useCallback((id, patch) => {
    if (!mapId || id == null) return;
    const opId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

    let prevSnapshot;
    setNodes(prev => {
      prevSnapshot = prev;
      return prev.map(n => n.id === id ? { ...n, ...patch, _pending: true } : n);
    });

    pendingOps.current.set(opId, {
      kind: 'node.update',
      id,
      rollback: () => setNodes(prevSnapshot),
    });

    sendJson({
      type: 'op',
      mapId,
      opId,
      payload: { kind: 'node.update', id, ...patch }
    });
  }, [mapId, sendJson]);

  const deleteNode = useCallback((id) => {
    if (!mapId || id == null) return;
    const opId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

    let removedNode, removedEdges;
    setNodes(prev => {
      removedNode = prev.find(n => n.id === id);
      return prev.filter(n => n.id !== id);
    });
    setEdges(prev => {
      removedEdges = prev.filter(e => e.fromId === id || e.toId === id);
      return prev.filter(e => e.fromId !== id && e.toId !== id);
    });

    pendingOps.current.set(opId, {
      kind: 'node.delete',
      id,
      rollback: () => {
        if (removedNode) setNodes(prev => [...prev, removedNode]);
        if (removedEdges?.length) setEdges(prev => [...prev, ...removedEdges]);
      },
    });

    sendJson({
      type: 'op',
      mapId,
      opId,
      payload: { kind: 'node.delete', id }
    });
  }, [mapId, sendJson]);

  const addEdge = useCallback(({ fromId, toId }) => {
    if (!mapId || fromId == null || toId == null || fromId === toId) return;

    // Avoid local duplicates
    const wouldDup = (list) =>
      list.some(e =>
        (e.fromId === fromId && e.toId === toId) ||
        (e.fromId === toId && e.toId === fromId)
      );

    const opId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const clientTempId = makeTempId('edge');

    setEdges(prev => {
      if (wouldDup(prev)) return prev;
      return [...prev, { id: clientTempId, fromId, toId, _pending: true }];
    });

    pendingOps.current.set(opId, {
      kind: 'edge.add',
      clientTempId,
      rollback: () => setEdges(prev => prev.filter(e => e.id !== clientTempId)),
    });

    sendJson({
      type: 'op',
      mapId,
      opId,
      payload: { kind: 'edge.add', fromId, toId, clientTempId }
    });
  }, [mapId, sendJson]);

  const deleteEdge = useCallback((id) => {
    if (!mapId || id == null) return;
    const opId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

    let removed;
    setEdges(prev => {
      removed = prev.find(e => e.id === id);
      return prev.filter(e => e.id !== id);
    });

    pendingOps.current.set(opId, {
      kind: 'edge.delete',
      id,
      rollback: () => { if (removed) setEdges(prev => [...prev, removed]); },
    });

    sendJson({
      type: 'op',
      mapId,
      opId,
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
