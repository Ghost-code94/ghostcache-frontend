// src/hooks/useMindMapSocket.js
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { v4 as uuid } from 'uuid';

const throttle = (fn, ms) => {
  let t = 0;
  return (...args) => {
    const now = Date.now();
    if (now - t >= ms) { t = now; fn(...args); }
  };
};

export function useMindMapSocket(mapId) {
  const [status, setStatus] = useState('idle'); // idle|connecting|open|closed
  const [peers, setPeers] = useState([]);
  const [nodes, setNodes] = useState([]);
  const [edges, setEdges] = useState([]);
  const [clientId, setClientId] = useState('');
  const wsRef = useRef(null);
  const tempIdMap = useRef(new Map()); // clientTempId -> serverId

  const connect = useCallback(() => {
    if (!mapId) return;
    setStatus('connecting');
    const wsProto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const url = `${wsProto}://${window.location.host}/ws/maps/${mapId}?clientId=${uuid()}`;
    const ws = new WebSocket(url);
    wsRef.current = ws;

    ws.onopen = () => setStatus('open');
    ws.onclose = () => { setStatus('closed'); };
    ws.onerror = () => { setStatus('closed'); };

    ws.onmessage = (evt) => {
      const msg = JSON.parse(evt.data);
      switch (msg.type) {
        case 'init': {
          setClientId(msg.clientId);
          setPeers(msg.payload.peers || []);
          const m = msg.payload.map;
          setNodes(m.nodes || []);
          setEdges(m.edges || []);
          break;
        }
        case 'presence': {
          const { action, peer } = msg.payload || {};
          setPeers((prev) => {
            const dict = new Map(prev.map(p => [p.clientId, p]));
            if (action === 'join') dict.set(peer.clientId, peer);
            if (action === 'leave') dict.delete(peer.clientId);
            return Array.from(dict.values());
          });
          break;
        }
        case 'cursor': {
          // Optional: keep a cursor map in state if you want to draw peer cursors
          break;
        }
        case 'ack': {
          const { clientTempId, serverId } = msg.payload || {};
          if (clientTempId && serverId) {
            tempIdMap.current.set(clientTempId, serverId);
            // Replace temp node id in local state
            setNodes((prev) => prev.map(n => (n.id === clientTempId ? { ...n, id: serverId } : n)));
          }
          break;
        }
        case 'op': {
          const { kind } = msg.payload || {};
          if (kind === 'node.added') {
            const { node } = msg.payload;
            setNodes((prev) => {
              // If a temp copy exists, replace by id; else append
              const hasTemp = prev.some(n => n.id === node.id);
              return hasTemp ? prev.map(n => (n.id === node.id ? node : n)) : [...prev, node];
            });
          } else if (kind === 'node.updated') {
            const { node } = msg.payload;
            setNodes((prev) => prev.map(n => (n.id === node.id ? node : n)));
          } else if (kind === 'node.deleted') {
            const { id } = msg.payload;
            setNodes((prev) => prev.filter(n => n.id !== id));
          } else if (kind === 'edge.added') {
            const { edge } = msg.payload;
            setEdges((prev) => [...prev, edge]);
          } else if (kind === 'edge.deleted') {
            const { id } = msg.payload;
            setEdges((prev) => prev.filter(e => e.id !== id));
          }
          break;
        }
        case 'error': {
          console.warn('MindMap WS error:', msg.message);
          break;
        }
        default:
          break;
      }
    };
  }, [mapId]);

  useEffect(() => {
    connect();
    return () => { wsRef.current?.close(); };
  }, [connect]);

  const send = useCallback((obj) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
  }, []);

  const sendCursor = useMemo(() => throttle((payload) => {
    send({ type: 'cursor', payload });
  }, 60), [send]);

  // Optimistic ops
  const addNode = useCallback(({ text, x, y, parentId = null }) => {
    const opId = uuid();
    const clientTempId = `temp-${uuid()}`;
    // Optimistic insert
    setNodes((prev) => [...prev, { id: clientTempId, mapId, text, x, y, parentId, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }]);
    send({ type: 'op', opId, payload: { kind: 'node.add', text, x, y, parentId, clientTempId } });
  }, [mapId, send]);

  const updateNode = useCallback((id, patch) => {
    const opId = uuid();
    const serverId = tempIdMap.current.get(id) || id;
    setNodes((prev) => prev.map(n => (n.id === id ? { ...n, ...patch, updatedAt: new Date().toISOString() } : n)));
    send({ type: 'op', opId, payload: { kind: 'node.update', id: serverId, ...patch } });
  }, [send]);

  const deleteNode = useCallback((id) => {
    const opId = uuid();
    const serverId = tempIdMap.current.get(id) || id;
    setNodes((prev) => prev.filter(n => n.id !== id));
    send({ type: 'op', opId, payload: { kind: 'node.delete', id: serverId } });
  }, [send]);

  const addEdge = useCallback((fromId, toId) => {
    const opId = uuid();
    send({ type: 'op', opId, payload: { kind: 'edge.add', fromId, toId } });
  }, [send]);

  const deleteEdge = useCallback((edgeId) => {
    const opId = uuid();
    send({ type: 'op', opId, payload: { kind: 'edge.delete', id: edgeId } });
  }, [send]);

  return {
    status, clientId, peers,
    nodes, setNodes,
    edges, setEdges,
    sendCursor, addNode, updateNode, deleteNode, addEdge, deleteEdge,
  };
}
