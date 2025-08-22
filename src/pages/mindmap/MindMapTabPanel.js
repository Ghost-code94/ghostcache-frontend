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
import React, { useEffect, useState, useCallback } from 'react';
import MindMapCanvas from './MindMapCanvas';
import { MindMapAPI } from '../../api/mindmap';
import { useMindMapSocket } from '../../hooks/useMindMapSocket';
import { toast } from 'react-toastify';

/**
 * We keep the old props signature so Dashboard can keep passing
 * { centralUser, connectedUsers, onViewStory }. We just don't use them.
 */
export default function MindMapTabPanel(/* { centralUser, connectedUsers, onViewStory } */) {
  const [mapId, setMapId] = useState(() => {
    const cached = localStorage.getItem('mindmap.defaultMapId');
    return cached ? Number(cached) : null;
  });

  // Create a default map once if none exists
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (mapId) return;
      try {
        const created = await MindMapAPI.create('My Map', 'Central Idea');
        if (!cancelled) {
          setMapId(created.id);
          localStorage.setItem('mindmap.defaultMapId', String(created.id));
        }
      } catch (e) {
        toast.error('Failed to create map');
      }
    })();
    return () => { cancelled = true; };
  }, [mapId]);

  const {
    status, peers,
    nodes, setNodes,
    edges, setEdges,
    sendCursor, addNode, updateNode, deleteNode, addEdge, deleteEdge
  } = useMindMapSocket(mapId);

  // Hard refresh from REST if needed (e.g., first paint while WS connects)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!mapId) return;
      try {
        const dto = await MindMapAPI.get(mapId);
        if (!cancelled) {
          setNodes(dto.nodes || []);
          setEdges(dto.edges || []);
        }
      } catch (e) {
        toast.error('Failed to load map');
      }
    })();
    return () => { cancelled = true; };
  }, [mapId, setNodes, setEdges]);

  const onAddNode = useCallback((payload) => addNode(payload), [addNode]);
  const onUpdateNode = useCallback((id, patch) => updateNode(id, patch), [updateNode]);
  const onDeleteNode = useCallback((id) => deleteNode(id), [deleteNode]);

  return (
    <div className="mind-map-section" role="tabpanel" aria-labelledby="tab-mind-map">
      <div style={{ display:'flex', gap:12, alignItems:'center', marginBottom:12 }}>
        <h2 style={{ margin: 0 }}>Mind Map</h2>
        <span style={{ opacity: 0.7 }}>WS: {status}</span>
        <span style={{ opacity: 0.7 }}>Peers: {peers.length}</span>

        {!!mapId && (
          <>
            <button onClick={async () => {
              const r = await MindMapAPI.setShare(mapId, true);
              toast.success(`Share link: ${window.location.origin}${r.shareUrlPath}`);
            }}>Share</button>
            <button onClick={async () => { await MindMapAPI.revokeShare(mapId); toast.info('Share revoked'); }}>
              Revoke Share
            </button>
            <button onClick={async () => {
              const md = await MindMapAPI.exportMarkdown(mapId);
              const blob = new Blob([md], { type: 'text/markdown' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url; a.download = 'mindmap.md'; a.click();
              URL.revokeObjectURL(url);
            }}>Export Markdown</button>
          </>
        )}
      </div>

      <MindMapCanvas
        nodes={nodes}
        edges={edges}
        onAddNode={onAddNode}
        onUpdateNode={onUpdateNode}
        onDeleteNode={onDeleteNode}
        onAddEdge={addEdge}
        sendCursor={sendCursor}
      />
    </div>
  );
}
