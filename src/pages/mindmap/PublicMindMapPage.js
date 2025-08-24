// src/pages/mindmap/PublicMindMapPage.jsx
import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import MindMapCanvas from './MindMapCanvas';
import { MindMapAPI } from '../../api/mindmap';
import { toast } from 'react-toastify';

export default function PublicMindMapPage() {
  const { token } = useParams();
  const [map, setMap]   = useState(null);
  const [nodes, setNodes] = useState([]);
  const [edges, setEdges] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const dto = await MindMapAPI.getPublicByToken(token);
        if (!alive) return;
        setMap(dto);
        setNodes(dto.nodes || []);
        setEdges(dto.edges || []);
      } catch (e) {
        toast.error(e?.message || 'This shared map could not be loaded.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [token]);

  if (loading) return <div style={{ padding: 16 }}>Loading…</div>;
  if (!map)     return <div style={{ padding: 16 }}>Not found.</div>;

  return (
    <div className="mind-map-section" style={{ padding: 16 }}>
      <div style={{ display:'flex', gap:12, alignItems:'center', marginBottom:12 }}>
        <h2 style={{ margin: 0 }}>{map.title}</h2>
        <span style={{ opacity: 0.7 }}>(read-only)</span>
      </div>

      <MindMapCanvas
        nodes={nodes}
        edges={edges}
        readOnly
      />
    </div>
  );
}
