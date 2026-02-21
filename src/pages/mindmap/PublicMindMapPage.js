// src/pages/mindmap/PublicMindMapPage.jsx
import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import MindMapCanvas from './MindMapCanvas';
import { MindMapAPI } from '../../api/mindmap';

export default function PublicMindMapPage() {
  const { token } = useParams();
  const [map, setMap] = useState(null);
  const [nodes, setNodes] = useState([]);
  const [edges, setEdges] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const dto = await MindMapAPI.getPublicByToken(token);
        if (!alive) return;
        setMap(dto);
        setNodes(dto.nodes || []);
        setEdges(dto.edges || []);
      } catch (e) {
        if (!alive) return;
        setError(e?.message || 'This shared map could not be loaded.');
        setMap(null);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [token]);

  if (loading) return <div style={{ padding: 16 }}>Loading…</div>;

  if (error) {
    return (
      <div style={{ padding: 16 }}>
        <div role="alert" style={{ marginBottom: 8 }}>
          {error}
        </div>
        <div style={{ opacity: 0.75 }}>Not found.</div>
      </div>
    );
  }

  if (!map) return <div style={{ padding: 16 }}>Not found.</div>;

  return (
    <div className="mind-map-section" style={{ padding: 16 }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 12 }}>
        <h2 style={{ margin: 0 }}>{map.title}</h2>
        <span style={{ opacity: 0.7 }}>(read-only)</span>
      </div>

      <MindMapCanvas nodes={nodes} edges={edges} readOnly />
    </div>
  );
}