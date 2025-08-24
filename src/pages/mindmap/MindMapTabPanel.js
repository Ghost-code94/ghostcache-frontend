// import React from 'react';
// import MindMap from '../../components/mindmap/MindMap';

// export default function MindMapTabPanel({ centralUser, connectedUsers, onViewStory }) {
//   return (
//     <div className="mind-map-section" role="tabpanel" aria-labelledby="tab-mind-map">
//       <h2>Mind Map</h2>
//       <MindMap
//         centralUser={centralUser}
//         connectedUsers={connectedUsers}
//         onViewStory={onViewStory}
//       />
//     </div>
//   );
// }

// src/pages/mindmap/MindMapTabPanel.jsx
import React, { useEffect, useState, useCallback, useRef } from 'react';
import MindMapCanvas from './MindMapCanvas';
import { MindMapAPI, buildShareUrl } from '../../api/mindmap';
import { useMindMapSocket } from '../../hooks/useMindMapSocket';
import { toast } from 'react-toastify';

const STORAGE_KEY = 'mindmap.defaultMapId';
const TOAST_CONTAINER_ID = 'root-toaster';

export default function MindMapTabPanel() {
  const [mapId, setMapId] = useState(() => {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? Number(raw) : null;
  });

  const setAndCacheMapId = useCallback((id) => {
    setMapId(id);
    if (id == null) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, String(id));
  }, []);

  const createDefault = useCallback(async () => {
    const created = await MindMapAPI.create('My Map', 'Central Idea');
    setAndCacheMapId(created.id);
    return created.id;
  }, [setAndCacheMapId]);

  const {
    status, peers,
    nodes, setNodes,
    edges, setEdges,
    sendCursor,
    // WS helpers (present if your WS layer supports these ops)
    addNode, updateNode, deleteNode, addEdge: addEdgeWS, deleteEdge
  } = useMindMapSocket(mapId || undefined);

  // 🔹 Baseline snapshot (what the server last knew)
  const baselineRef = useRef({ nodes: [], edges: [] });

  // Ensure we have a map, then hydrate & set baseline
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        if (!mapId) {
          await createDefault();
          return;
        }
        const dto = await MindMapAPI.get(mapId);
        if (!alive) return;
        setNodes(dto.nodes || []);
        setEdges(dto.edges || []);
        baselineRef.current = {
          nodes: (dto.nodes || []).map(n => ({ ...n })),
          edges: (dto.edges || []).map(e => ({ ...e })),
        };
      } catch (e) {
        if (e.status === 403 || e.status === 404) {
          setAndCacheMapId(null);
          toast.info('Made you a fresh mind map.', { containerId: TOAST_CONTAINER_ID });
        } else {
          toast.error(e.message || 'Failed to load map', { containerId: TOAST_CONTAINER_ID });
        }
      }
    })();
    return () => { alive = false; };
  }, [mapId, createDefault, setAndCacheMapId, setNodes, setEdges]);

  // Editing callbacks (local/WS)
  const onAddNode    = useCallback((payload)   => addNode(payload),        [addNode]);
  const onUpdateNode = useCallback((id, patch) => updateNode(id, patch),   [updateNode]);
  const onDeleteNode = useCallback((id)        => deleteNode(id),          [deleteNode]);

  // Add edge (WS-first, REST fallback)
  const onAddEdge = useCallback(async ({ fromId, toId }) => {
    if (!mapId) return;

    // block self edges + dupes (local check)
    const dup = edges.some(e =>
      (e.fromId === fromId && e.toId === toId) ||
      (e.fromId === toId && e.toId === fromId)
    );
    if (dup || fromId === toId) return;

    if (typeof addEdgeWS === 'function') {
      // optimistic add
      setEdges(prev => [...prev, { id: `tmp-${fromId}-${toId}`, fromId, toId }]);
      try {
        await addEdgeWS({ fromId, toId }); // server persists & broadcasts
      } catch (e) {
        // rollback on failure
        setEdges(prev => prev.filter(e2 => e2.id !== `tmp-${fromId}-${toId}`));
        toast.error(e?.message || 'Failed to add edge', { containerId: TOAST_CONTAINER_ID });
      }
      return;
    }

    // REST fallback (idempotent)
    try {
      const edge = await MindMapAPI.addEdge(mapId, fromId, toId, { existingEdges: edges });
      setEdges(prev => {
        const exists = prev.some(e =>
          (e.fromId === edge.fromId && e.toId === edge.toId) ||
          (e.fromId === edge.toId && e.toId === edge.fromId)
        );
        return exists ? prev : [...prev, edge];
      });
    } catch (e) {
      if (e.status === 401) {
        toast.error('Please sign in to add edges.', { containerId: TOAST_CONTAINER_ID });
      } else if (e.status === 403) {
        toast.error('You don’t have permission to edit this map.', { containerId: TOAST_CONTAINER_ID });
      } else {
        toast.error(e.message || 'Failed to add edge', { containerId: TOAST_CONTAINER_ID });
      }
    }
  }, [mapId, edges, setEdges, addEdgeWS]);

  // 🔹 SAVE = diff baselineRef vs current state and persist via REST
  const onSave = useCallback(async () => {
    if (!mapId) return;
    try {
      const prevNodes = baselineRef.current.nodes || [];
      const prevEdges = baselineRef.current.edges || [];
      const nextNodes = nodes || [];
      const nextEdges = edges || [];

      const fresh = await MindMapAPI.saveDiff(mapId, {
        prevNodes, prevEdges, nextNodes, nextEdges,
      });

      // Update UI & baseline to canonical server data
      setNodes(fresh.nodes || []);
      setEdges(fresh.edges || []);
      baselineRef.current = {
        nodes: (fresh.nodes || []).map(n => ({ ...n })),
        edges: (fresh.edges || []).map(e => ({ ...e })),
      };

      toast.success('Map saved.', { containerId: TOAST_CONTAINER_ID });
    } catch (e) {
      toast.error(e?.message || 'Failed to save map', { containerId: TOAST_CONTAINER_ID });
    }
  }, [mapId, nodes, edges, setNodes, setEdges]);

  // Share / Revoke / Export (unchanged behavior)
  const onShare = useCallback(async () => {
    if (!mapId) return;
    try {
      const res = await MindMapAPI.setShare(mapId, true);
      if (res?.shareUrlPath) {
        const url = buildShareUrl(res);
        let copied = false;
        try { await navigator.clipboard.writeText(url); copied = true; } catch {}
        toast.success(
          <span>{copied ? 'Share link copied!' : 'Share link ready'} — <a href={url} target="_blank" rel="noreferrer">Open</a></span>,
          { containerId: TOAST_CONTAINER_ID }
        );
      } else if (res?.message) {
        toast.info(res.message, { containerId: TOAST_CONTAINER_ID });
      } else {
        toast.error('Unexpected response from share endpoint.', { containerId: TOAST_CONTAINER_ID });
        console.error('Unexpected /share response:', res);
      }
    } catch (e) {
      if (e.status === 401) {
        toast.error('Please sign in to share this map.', { containerId: TOAST_CONTAINER_ID });
      } else if (e.status === 403) {
        toast.error('You don’t have permission to share this map. Creating a new one…', { containerId: TOAST_CONTAINER_ID });
        setAndCacheMapId(null);
      } else {
        toast.error(e.message || 'Failed to share map', { containerId: TOAST_CONTAINER_ID });
      }
    }
  }, [mapId, setAndCacheMapId]);

  const onRevoke = useCallback(async () => {
    if (!mapId) return;
    try {
      const res = await MindMapAPI.revokeShare(mapId);
      toast.info(res?.message || 'Share revoked', { containerId: TOAST_CONTAINER_ID });
    } catch (e) {
      if (e.status === 403) {
        toast.error('You don’t have permission on this map. Creating a new one…', { containerId: TOAST_CONTAINER_ID });
        setAndCacheMapId(null);
      } else {
        toast.error(e.message || 'Failed to revoke share', { containerId: TOAST_CONTAINER_ID });
      }
    }
  }, [mapId, setAndCacheMapId]);

  const onExport = useCallback(async () => {
    if (!mapId) return;
    try {
      const md = await MindMapAPI.exportMarkdown(mapId);
      const blob = new Blob([md], { type: 'text/markdown' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'mindmap.md'; a.click();
      URL.revokeObjectURL(url);
      toast.success('Exported mindmap.md', { containerId: TOAST_CONTAINER_ID });
    } catch (e) {
      if (e.status === 403) {
        toast.error('You don’t have permission to export this map.', { containerId: TOAST_CONTAINER_ID });
      } else {
        toast.error(e.message || 'Export failed', { containerId: TOAST_CONTAINER_ID });
      }
    }
  }, [mapId]);

  return (
    <div className="mind-map-section" role="tabpanel" aria-labelledby="tab-mind-map">
      <div style={{ display:'flex', gap:12, alignItems:'center', marginBottom:12 }}>
        <h2 style={{ margin: 0 }}>Mind Map</h2>
        <span style={{ opacity: 0.7 }}>WS: {status}</span>
        <span style={{ opacity: 0.7 }}>Peers: {peers.length}</span>
        {!!mapId && (
          <>
            <button onClick={onSave}>Save</button>
            <button onClick={onShare}>Share</button>
            <button onClick={onRevoke}>Revoke Share</button>
            <button onClick={onExport}>Export Markdown</button>
            <button
              onClick={() => {
                setAndCacheMapId(null);
                toast.info('Resetting map…', { containerId: TOAST_CONTAINER_ID });
              }}
            >
              Reset Map
            </button>
          </>
        )}
      </div>

      <MindMapCanvas
        nodes={nodes}
        edges={edges}
        onAddNode={onAddNode}
        onUpdateNode={onUpdateNode}
        onDeleteNode={onDeleteNode}
        onAddEdge={onAddEdge}
        sendCursor={sendCursor}
      />
    </div>
  );
}

