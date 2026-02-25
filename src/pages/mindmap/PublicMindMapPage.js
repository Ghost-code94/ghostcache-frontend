// src/pages/mindmap/PublicMindMapPage.jsx
import React, { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import MindMapCanvas from './MindMapCanvas';
import { MindMapAPI } from '../../api/mindmap';
import './PublicMindMapPage.css';

export default function PublicMindMapPage() {
  const { token } = useParams();
  const [map, setMap] = useState(null);
  const [nodes, setNodes] = useState([]);
  const [edges, setEdges] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const shortToken = useMemo(() => {
    const t = String(token || '');
    if (!t) return '';
    return t.length <= 10 ? t : `${t.slice(0, 6)}…${t.slice(-4)}`;
  }, [token]);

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

  if (loading) {
    return (
      <div className="pmmp-wrap">
        <div className="pmmp-card" role="status" aria-live="polite">
          <div className="pmmp-spinner" aria-hidden="true" />
          <div className="pmmp-cardTitle">Loading shared mind map…</div>
          <div className="pmmp-cardSub">Pulling nodes from the void.</div>
        </div>
      </div>
    );
  }

  if (error || !map) {
    return (
      <div className="pmmp-wrap">
        <div className="pmmp-card pmmp-card--error" role="alert">
          <div className="pmmp-cardTitle">Couldn’t load this shared map</div>
          <div className="pmmp-cardSub">{error || 'Not found.'}</div>

          <div className="pmmp-errorMeta">
            <span className="pmmp-badge">Token: {shortToken || '—'}</span>
            <span className="pmmp-muted">It may be revoked or expired.</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pmmp-page">
      <div className="pmmp-header">
        <div className="pmmp-headerLeft">
          <h2 className="pmmp-title">{map.title || 'Shared Mind Map'}</h2>
          <div className="pmmp-meta">
            <span className="pmmp-badge pmmp-badge--readonly">Read-only</span>
            <span className="pmmp-badge">Token: {shortToken}</span>
          </div>
        </div>

        <div className="pmmp-headerRight">
          <button
            type="button"
            className="pmmp-btn"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(window.location.href);
              } catch {}
            }}
            title="Copy link"
          >
            Copy link
          </button>
        </div>
      </div>

      {/* MindMapCanvas already contains minimap + view controls + HUD styles via your new CSS */}
      <div className="pmmp-canvasFrame">
        <MindMapCanvas nodes={nodes} edges={edges} readOnly />
      </div>
    </div>
  );
}