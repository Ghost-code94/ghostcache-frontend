import React, { useEffect, useState, useCallback, useRef } from 'react';
import MindMapCanvas from './MindMapCanvas';
import MyMapsPicker from './MyMapsPicker';
import CollaboratorsPanel from './CollaboratorsPanel';
import {
  MindMapAPI,
  buildShareUrl,
  listAccessibleMaps,
  listCollaborators as apiListCollaborators,
} from '../../api/mindmap';
import { useMindMapSocket } from '../../hooks/useMindMapSocket';
import { toast } from 'react-toastify';
import './MindMapTabPanel.css'; // toolbar/settings styles

const STORAGE_KEY = 'mindmap.defaultMapId';
const TOAST_CONTAINER_ID = 'root-toaster';

/** Tiny portal so we can render the gear/settings outside the canvas stacking context (Safari fix) */
function Portal({ children, container }) {
  const hostRef = useRef(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const root = container || document.body;
    const el = document.createElement('div');
    hostRef.current = el;
    root.appendChild(el);
    setMounted(true);
    return () => {
      try { root.removeChild(el); } catch {}
    };
  }, [container]);

  if (!mounted || !hostRef.current) return null;
  return window.ReactDOM
    ? window.ReactDOM.createPortal(children, hostRef.current)
    : require('react-dom').createPortal(children, hostRef.current);
}

/** media query helper that updates on resize (so toggling window width switches modes live) */
function useIsDesktop(bp = '(min-width: 1200px)') {
  const [isDesktop, setIsDesktop] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia(bp).matches;
  });
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mql = window.matchMedia(bp);
    const handler = () => setIsDesktop(mql.matches);
    handler();
    mql.addEventListener ? mql.addEventListener('change', handler) : mql.addListener(handler);
    return () => {
      mql.removeEventListener ? mql.removeEventListener('change', handler) : mql.removeListener(handler);
    };
  }, [bp]);
  return isDesktop;
}

export default function MindMapTabPanel() {
  const [mapId, setMapId] = useState(() => {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? Number(raw) : null;
  });
  const [pickerOpen, setPickerOpen] = useState(() => !localStorage.getItem(STORAGE_KEY));
  const [mapsList, setMapsList] = useState([]);
  const [mapTitle, setMapTitle] = useState('Mind Map');
  const [collaborators, setCollaborators] = useState([]);

  // Settings UI
  const [showSettings, setShowSettings] = useState(false);
  const settingsCardRef = useRef(null);   // card (inline OR portaled)
  const gearBtnRef = useRef(null);        // button (inline OR portaled)
  const isDesktop = useIsDesktop();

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
    addNode, updateNode, deleteNode, addEdge: addEdgeWS, deleteEdge
  } = useMindMapSocket(mapId || undefined);

  const baselineRef = useRef({ nodes: [], edges: [] });

  const refreshMapsList = useCallback(async () => {
    try {
      const arr = await listAccessibleMaps();
      setMapsList(arr);
    } catch (e) {
      toast.error(e?.message || 'Failed to load maps', { containerId: TOAST_CONTAINER_ID });
    }
  }, []);

  useEffect(() => {
    let alive = true;
    if (!pickerOpen) return;
    (async () => {
      await refreshMapsList();
      if (!alive) return;
    })();
    return () => { alive = false; };
  }, [pickerOpen, refreshMapsList]);

  // hydrate map + collaborators
  useEffect(() => {
    let alive = true;
    (async () => {
      if (!mapId) return;
      try {
        const dto = await MindMapAPI.get(mapId);
        if (!alive) return;

        setMapTitle(dto.title || 'Mind Map');
        setNodes(dto.nodes || []);
        setEdges(dto.edges || []);
        baselineRef.current = {
          nodes: (dto.nodes || []).map(n => ({ ...n })),
          edges: (dto.edges || []).map(e => ({ ...e })),
        };

        if (Array.isArray(dto.collaborators)) {
          setCollaborators(dto.collaborators);
        } else if (typeof apiListCollaborators === 'function') {
          try {
            const list = await apiListCollaborators(mapId);
            if (alive) setCollaborators(Array.isArray(list) ? list : []);
          } catch {
            setCollaborators([]);
          }
        } else {
          setCollaborators([]);
        }
      } catch (e) {
        if (e.status === 403 || e.status === 404) {
          setAndCacheMapId(null);
          setMapTitle('Mind Map');
          setCollaborators([]);
          toast.info('You no longer have access to that map.', { containerId: TOAST_CONTAINER_ID });
          setPickerOpen(true);
        } else {
          toast.error(e.message || 'Failed to load map', { containerId: TOAST_CONTAINER_ID });
        }
      }
    })();
    return () => { alive = false; };
  }, [mapId, setNodes, setEdges, setAndCacheMapId]);

  const refreshCollaborators = useCallback(async () => {
    if (!mapId) return;
    try {
      const dto = await MindMapAPI.get(mapId);
      if (Array.isArray(dto.collaborators)) {
        setCollaborators(dto.collaborators);
        return;
      }
    } catch {}
    if (typeof apiListCollaborators === 'function') {
      try {
        const list = await apiListCollaborators(mapId);
        setCollaborators(Array.isArray(list) ? list : []);
      } catch {}
    }
  }, [mapId]);

  // editing
  const onAddNode    = useCallback((payload)   => addNode(payload),        [addNode]);
  const onUpdateNode = useCallback((id, patch) => updateNode(id, patch),   [updateNode]);
  const onDeleteNode = useCallback((id)        => deleteNode(id),          [deleteNode]);

  const onAddEdge = useCallback(({ fromId, toId }) => {
    if (!mapId) return;
    addEdgeWS({ fromId, toId });
  }, [mapId, addEdgeWS]);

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

      setNodes(fresh.nodes || []);
      setEdges(fresh.edges || []);
      baselineRef.current = {
        nodes: (fresh.nodes || []).map(n => ({ ...n })),
        edges: (fresh.edges || []).map(e => ({ ...e })),
      };
      toast.success('Map saved.', { containerId: TOAST_CONTAINER_ID });
      if (pickerOpen) refreshMapsList();
    } catch (e) {
      toast.error(e?.message || 'Failed to save map', { containerId: TOAST_CONTAINER_ID });
    }
  }, [mapId, nodes, edges, setNodes, setEdges, pickerOpen, refreshMapsList]);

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
        toast.error('You don’t have permission to share this map.', { containerId: TOAST_CONTAINER_ID });
      } else {
        toast.error(e.message || 'Failed to share map', { containerId: TOAST_CONTAINER_ID });
      }
    }
  }, [mapId]);

  const onRevoke = useCallback(async () => {
    if (!mapId) return;
    try {
      const res = await MindMapAPI.revokeShare(mapId);
      toast.info(res?.message || 'Share revoked', { containerId: TOAST_CONTAINER_ID });
    } catch (e) {
      if (e.status === 403) {
        toast.error('You don’t have permission on this map.', { containerId: TOAST_CONTAINER_ID });
      } else {
        toast.error(e.message || 'Failed to revoke share', { containerId: TOAST_CONTAINER_ID });
      }
    }
  }, [mapId]);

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

  const renameCurrent = useCallback(async () => {
    if (!mapId) return;
    const newTitle = window.prompt('Rename map to:', mapTitle || '');
    if (newTitle == null) return;
    const trimmed = newTitle.trim();
    if (!trimmed) {
      toast.info('Title unchanged.', { containerId: TOAST_CONTAINER_ID });
      return;
    }
    try {
      const dto = await MindMapAPI.updateTitle(mapId, trimmed);
      setMapTitle(dto.title || trimmed);
      toast.success('Map renamed.', { containerId: TOAST_CONTAINER_ID });
      refreshMapsList();
    } catch (e) {
      toast.error(e?.message || 'Failed to rename map', { containerId: TOAST_CONTAINER_ID });
    }
  }, [mapId, mapTitle, refreshMapsList]);

  const deleteCurrent = useCallback(async () => {
    if (!mapId) return;
    const ok = window.confirm('Delete this map permanently? This cannot be undone.');
    if (!ok) return;
    try {
      await MindMapAPI.delete(mapId);
      toast.success('Map deleted.', { containerId: TOAST_CONTAINER_ID });
      setAndCacheMapId(null);
      setMapTitle('Mind Map');
      setCollaborators([]);
      setPickerOpen(true);
      refreshMapsList();
    } catch (e) {
      toast.error(e?.message || 'Failed to delete map', { containerId: TOAST_CONTAINER_ID });
    }
  }, [mapId, refreshMapsList, setAndCacheMapId]);

  const handleRenameInPicker = useCallback(async (m) => {
    const newTitle = window.prompt('Rename map to:', m.title || '');
    if (newTitle == null) return;
    const trimmed = newTitle.trim();
    if (!trimmed) return;
    try {
      await MindMapAPI.updateTitle(m.id, trimmed);
      toast.success('Map renamed.', { containerId: TOAST_CONTAINER_ID });
      await refreshMapsList();
      if (m.id === mapId) setMapTitle(trimmed);
    } catch (e) {
      toast.error(e?.message || 'Failed to rename map', { containerId: TOAST_CONTAINER_ID });
    }
  }, [mapId, refreshMapsList]);

  const handleDeleteInPicker = useCallback(async (m) => {
    const ok = window.confirm(`Delete “${m.title}”? This cannot be undone.`);
    if (!ok) return;
    try {
      await MindMapAPI.delete(m.id);
      toast.success('Map deleted.', { containerId: TOAST_CONTAINER_ID });
      await refreshMapsList();
      if (m.id === mapId) {
        setAndCacheMapId(null);
        setMapTitle('Mind Map');
        setCollaborators([]);
      }
    } catch (e) {
      toast.error(e?.message || 'Failed to delete map', { containerId: TOAST_CONTAINER_ID });
    }
  }, [mapId, refreshMapsList, setAndCacheMapId]);

  const openPicker   = useCallback(() => setPickerOpen(true), []);
  const closePicker  = useCallback(() => setPickerOpen(false), []);
  const selectMap    = useCallback((m) => { setAndCacheMapId(m.id); setPickerOpen(false); }, [setAndCacheMapId]);
  const createMap    = useCallback(async () => {
    try {
      const id = await createDefault();
      setPickerOpen(false);
      toast.success('New map created', { containerId: TOAST_CONTAINER_ID });
      await refreshMapsList();
      return id;
    } catch (e) {
      toast.error(e?.message || 'Failed to create map', { containerId: TOAST_CONTAINER_ID });
    }
  }, [createDefault, refreshMapsList]);

  // Close settings on outside click or Escape (works for inline AND portaled)
  useEffect(() => {
    if (!showSettings) return;
    const onDocClick = (e) => {
      const card = settingsCardRef.current;
      const gear = gearBtnRef.current;
      const target = e.target;
      if (card && card.contains(target)) return;
      if (gear && gear.contains(target)) return;
      setShowSettings(false);
    };
    const onKey = (e) => { if (e.key === 'Escape') setShowSettings(false); };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [showSettings]);

  return (
    <div className="mind-map-section" role="tabpanel" aria-labelledby="tab-mind-map">
      {/* Toolbar */}
      <div className="mmt-toolbar">
        <div className="mmt-title">
          <h2 className="mmt-title__text">{mapTitle}</h2>
          <div className="mmt-title__meta" aria-live="polite">
            <span title="WebSocket status">WS: {status}</span>
            <span title="Connected peers">Peers: {peers.length}</span>
          </div>
        </div>

        {/* SETTINGS UI:
            - Mobile/tablet: inline (same DOM subtree)
            - Desktop: via Portal + fixed positioning so Safari can't hide it behind transformed canvas */}
        {!isDesktop ? (
          <div className="mmt-settings">
            <button
              ref={gearBtnRef}
              type="button"
              className="mmt-gear-btn"
              aria-haspopup="dialog"
              aria-expanded={showSettings}
              aria-label={showSettings ? 'Hide settings' : 'Show settings'}
              onClick={() => setShowSettings(v => !v)}
            >
              <svg viewBox="0 0 24 24" className="mmt-gear-icon" aria-hidden="true">
                <path d="M12 8a4 4 0 100 8 4 4 0 000-8zm9.4 4a7.53 7.53 0 00-.06-.99l2.12-1.65-2-3.46-2.5.64a7.7 7.7 0 00-1.7-.99l-.38-2.57H9.12l-.38 2.57c-.6.24-1.16.56-1.7.99l-2.5-.64-2 3.46L4.66 11c-.04.33-.06.66-.06 1 0 .34.02.67.06 1l-2.12 1.65 2 3.46 2.5-.64c.54.42 1.1.75 1.7.99l.38 2.57h5.08l.38-2.57c.6-.24 1.16-.57 1.7-.99l2.5.64 2-3.46L21.34 13c.04-.33.06-.66.06-1z" />
              </svg>
            </button>

            {showSettings && (
              <div
                ref={settingsCardRef}
                className="mmt-settings-card"
                role="dialog"
                aria-label="Mind map settings"
              >
                <div className="mmt-actions">
                  <button className="mmt-btn" onClick={openPicker}>My Maps</button>
                  {!mapId && <button className="mmt-btn" onClick={createMap}>Create Map</button>}

                  {!!mapId && (
                    <>
                      <button className="mmt-btn" onClick={onSave}>Save</button>
                      <button className="mmt-btn" onClick={renameCurrent}>Rename</button>
                      <button className="mmt-btn mmt-btn--danger" onClick={deleteCurrent}>Delete</button>
                      <div className="mmt-divider" />
                      <button className="mmt-btn" onClick={onShare}>Share</button>
                      <button className="mmt-btn" onClick={onRevoke}>Revoke Share</button>
                      <button className="mmt-btn" onClick={onExport}>Export Markdown</button>
                      <div className="mmt-divider" />
                      <button
                        className="mmt-btn"
                        onClick={() => {
                          setAndCacheMapId(null);
                          setMapTitle('Mind Map');
                          setCollaborators([]);
                          setPickerOpen(true);
                          toast.info('Select a map to open…', { containerId: TOAST_CONTAINER_ID });
                        }}
                      >
                        Close Map
                      </button>
                    </>
                  )}
                </div>

                {!!mapId && (
                  <div className="mmt-collab">
                    <h4 className="mmt-subtitle">Collaborators</h4>
                    <CollaboratorsPanel
                      mapId={mapId}
                      currentCollaborators={collaborators}
                      onChange={refreshCollaborators}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <Portal>
            <button
              ref={gearBtnRef}
              type="button"
              className="mmt-gear-btn mmt-gear-btn--fixed"
              aria-haspopup="dialog"
              aria-expanded={showSettings}
              aria-label={showSettings ? 'Hide settings' : 'Show settings'}
              onClick={() => setShowSettings(v => !v)}
            >
              <svg viewBox="0 0 24 24" className="mmt-gear-icon" aria-hidden="true">
                <path d="M12 8a4 4 0 100 8 4 4 0 000-8zm9.4 4a7.53 7.53 0 00-.06-.99l2.12-1.65-2-3.46-2.5.64a7.7 7.7 0 00-1.7-.99l-.38-2.57H9.12l-.38 2.57c-.6.24-1.16.56-1.7.99l-2.5-.64-2 3.46L4.66 11c-.04.33-.06.66-.06 1 0 .34.02.67.06 1l-2.12 1.65 2 3.46 2.5-.64c.54.42 1.1.75 1.7.99l.38 2.57h5.08l.38-2.57c.6-.24 1.16-.57 1.7-.99l2.5.64 2-3.46L21.34 13c.04-.33.06-.66.06-1z" />
              </svg>
            </button>

            {showSettings && (
              <div
                ref={settingsCardRef}
                className="mmt-settings-card mmt-settings-card--fixed"
                role="dialog"
                aria-label="Mind map settings"
              >
                <div className="mmt-actions">
                  <button className="mmt-btn" onClick={openPicker}>My Maps</button>
                  {!mapId && <button className="mmt-btn" onClick={createMap}>Create Map</button>}

                  {!!mapId && (
                    <>
                      <button className="mmt-btn" onClick={onSave}>Save</button>
                      <button className="mmt-btn" onClick={renameCurrent}>Rename</button>
                      <button className="mmt-btn mmt-btn--danger" onClick={deleteCurrent}>Delete</button>
                      <div className="mmt-divider" />
                      <button className="mmt-btn" onClick={onShare}>Share</button>
                      <button className="mmt-btn" onClick={onRevoke}>Revoke Share</button>
                      <button className="mmt-btn" onClick={onExport}>Export Markdown</button>
                      <div className="mmt-divider" />
                      <button
                        className="mmt-btn"
                        onClick={() => {
                          setAndCacheMapId(null);
                          setMapTitle('Mind Map');
                          setCollaborators([]);
                          setPickerOpen(true);
                          toast.info('Select a map to open…', { containerId: TOAST_CONTAINER_ID });
                        }}
                      >
                        Close Map
                      </button>
                    </>
                  )}
                </div>

                {!!mapId && (
                  <div className="mmt-collab">
                    <h4 className="mmt-subtitle">Collaborators</h4>
                    <CollaboratorsPanel
                      mapId={mapId}
                      currentCollaborators={collaborators}
                      onChange={refreshCollaborators}
                    />
                  </div>
                )}
              </div>
            )}
          </Portal>
        )}
      </div>

      {pickerOpen && (
        <MyMapsPicker
          maps={mapsList}
          onSelect={selectMap}
          onCreate={createMap}
          onClose={closePicker}
          onRenameMap={handleRenameInPicker}
          onDeleteMap={handleDeleteInPicker}
        />
      )}

      {!!mapId && (
        <MindMapCanvas
          nodes={nodes}
          edges={edges}
          onAddNode={onAddNode}
          onUpdateNode={onUpdateNode}
          onDeleteNode={onDeleteNode}
          onAddEdge={onAddEdge}
          sendCursor={sendCursor}
        />
      )}
    </div>
  );
}
