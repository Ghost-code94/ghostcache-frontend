// useMindMapSocket.js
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
  const noReconnectRef = useRef(false); // guard to stop reconnecting on terminal conditions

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
    const r = reason.toLowerCase();
    return r.includes('map deleted') || r.includes('forbidden') || r.includes('not found') || r.includes('invalid map');
  };
  const isTerminalCode = (code) => {
    // 1008 = POLICY_VIOLATION, 1003 = CANNOT_ACCEPT
    return code === 1008 || code === 1003;
  };

  // ──────────────────────────────────────────────────────────────────────
  // connect / reconnect when mapId changes
  // ──────────────────────────────────────────────────────────────────────
  useEffect(() => {
    // close previous
    if (wsRef.current) {
      try { wsRef.current.close(); } catch {}
      wsRef.current = null;
    }
    // reset presence and terminal guard on map switch
    setPeers([]);
    noReconnectRef.current = false;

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
            // Hook exposes sendCursor; actual rendering is up to canvas layer.
            break;
          }

          case 'ack': {
            // Flexible ack handler:
            // expected shapes:
            //  { payload: { opId, ok, kind, clientTempId, serverId } }
            // or legacy: { payload: { clientTempId, serverId } }
            const a = msg.payload || {};
            const rec = a.opId ? pendingOps.current.get(a.opId) : null;
            const kind = a.kind || rec?.kind;

            if (rec && a.ok === false) {
              // failure -> rollback
              rec.rollback?.();
              pendingOps.current.delete(a.opId);
              break;
            }

            if (kind === 'node.add' && a.clientTempId && Number.isInteger(a.serverId)) {
              tempIdMap.current.set(a.clientTempId, a.serverId);
              // swap temp node id -> real id
              setNodes(prev => prev.map(n => n.id === a.clientTempId ? { ...n, id: a.serverId, _pending: false } : n));
              // update edges that reference the temp node id
              setEdges(prev => replaceIdsInEdges(prev, a.clientTempId, a.serverId));
            } else if (kind === 'edge.add' && a.clientTempId && Number.isInteger(a.serverId)) {
              setEdges(prev => prev.map(e => e.id === a.clientTempId ? { ...e, id: a.serverId, _pending: false } : e));
            } else if (kind === 'node.update' && rec?.id != null) {
              setNodes(prev => prev.map(n => n.id === rec.id ? { ...n, _pending: false } : n));
            } // node.delete needs no change (already removed)

            if (a.opId) pendingOps.current.delete(a.opId);
            break;
          }

          case 'op': {
            const { kind } = msg.payload || {};
            if (kind === 'node.added') {
              const { node } = msg.payload || {};
              if (node?.id != null) {
                setNodes(prev => {
                  // If already present (e.g., via ack -> id remap), ensure not pending
                  const i = prev.findIndex(n => n.id === node.id);
                  if (i !== -1) {
                    const copy = prev.slice(); copy[i] = { ...copy[i], ...node, _pending: false };
                    return copy;
                  }
                  // If a temp node existed and server broadcast didn't include opId mapping,
                  // try replace by content-based heuristics (best-effort).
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
                  // Replace a matching temp edge (same endpoints, pending)
                  const k = prev.findIndex(e =>
                    e._pending &&
                    ((e.fromId === edge.fromId && e.toId === edge.toId) ||
                     (e.fromId === edge.toId   && e.toId === edge.fromId))
                  );
                  if (k !== -1) {
                    const copy = prev.slice(); copy[k] = { ...edge, _pending: false }; return copy;
                  }
                  // Else ensure no duplicate undirected edge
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
            // If the server tells us something terminal, stop reconnecting and close.
            const message = (msg.message || '').toString();
            if (isTerminalReason(message)) {
              noReconnectRef.current = true;
              try { wsRef.current?.close(); } catch {}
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
      setStatus('closed');
      // If user closed the map or we've been told not to reconnect, stop.
      if (!mapId) return;

      const reason = (ev?.reason || '');
      const code   = ev?.code;
      const terminal = noReconnectRef.current || isTerminalCode(code) || isTerminalReason(reason);

      if (terminal) {
        return; // do not reconnect
      }

      // simple capped backoff
      const n = Math.min(8, reconnect.current.attempts++);
      const ms = 500 * Math.pow(2, n);
      reconnect.current.timer = setTimeout(() => {
        if (wsRef.current) try { wsRef.current.close(); } catch {}
        wsRef.current = null;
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
