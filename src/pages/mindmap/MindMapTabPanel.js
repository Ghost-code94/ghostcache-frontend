import React, { useEffect, useState, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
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
import { useGithubIntegration } from '../openai-query/useGithubIntegration';
import './MindMapTabPanel.css';

const STORAGE_KEY = 'mindmap.defaultMapId';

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
      try {
        root.removeChild(el);
      } catch {}
    };
  }, [container]);

  if (!mounted || !hostRef.current) return null;
  return createPortal(children, hostRef.current);
}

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

export default function MindMapTabPanel({ preferredMapId = null, syncNonce = 0 }) {
  const [mapId, setMapId] = useState(() => {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? Number(raw) : null;
  });
  const [pickerOpen, setPickerOpen] = useState(() => !localStorage.getItem(STORAGE_KEY));
  const [mapsList, setMapsList] = useState([]);
  const [mapTitle, setMapTitle] = useState('Mind Map');
  const [collaborators, setCollaborators] = useState([]);
  const [savingMapSettings, setSavingMapSettings] = useState(false);
  const gh = useGithubIntegration();

  // Inline feedback (replaces toasts)
  const [uiMessage, setUiMessage] = useState('');
  const [uiError, setUiError] = useState('');

  useEffect(() => {
    if (!uiMessage) return;
    const t = setTimeout(() => setUiMessage(''), 2500);
    return () => clearTimeout(t);
  }, [uiMessage]);

  useEffect(() => {
    if (!uiError) return;
    const t = setTimeout(() => setUiError(''), 3500);
    return () => clearTimeout(t);
  }, [uiError]);

  // Settings UI
  const [showSettings, setShowSettings] = useState(false);
  const [showCollaborators, setShowCollaborators] = useState(false);
  const settingsCardRef = useRef(null);
  const gearBtnRef = useRef(null);
  const collaboratorsCardRef = useRef(null);
  const collaboratorsBtnRef = useRef(null);
  const isDesktop = useIsDesktop();

  const setAndCacheMapId = useCallback((id) => {
    setMapId(id);
    if (id == null) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, String(id));
  }, []);

  useEffect(() => {
    if (!syncNonce) return;
    const nextId = Number(preferredMapId);
    if (!Number.isInteger(nextId) || nextId <= 0) return;
    setAndCacheMapId(nextId);
  }, [syncNonce, preferredMapId, setAndCacheMapId]);

  const createDefault = useCallback(async () => {
    const created = await MindMapAPI.create('My Map', 'Central Idea');
    setAndCacheMapId(created.id);
    return created.id;
  }, [setAndCacheMapId]);

  const {
    status,
    peers,
    nodes,
    setNodes,
    edges,
    setEdges,
    sendCursor,
    updateNode,
    deleteNode,
    addEdge: addEdgeWS,
    deleteEdge,
  } = useMindMapSocket(mapId || undefined);

  const baselineRef = useRef({ nodes: [], edges: [] });

  const refreshMapsList = useCallback(async () => {
    setUiError('');
    try {
      const arr = await listAccessibleMaps();
      setMapsList(Array.isArray(arr) ? arr : []);
    } catch (e) {
      setUiError(e?.message || 'Failed to load maps.');
    }
  }, []);

  useEffect(() => {
    let alive = true;
    if (!pickerOpen) return;
    (async () => {
      await refreshMapsList();
      if (!alive) return;
    })();
    return () => {
      alive = false;
    };
  }, [pickerOpen, refreshMapsList]);

  // hydrate map + collaborators
  useEffect(() => {
    let alive = true;
    (async () => {
      if (!mapId) return;

      setUiError('');
      try {
        const dto = await MindMapAPI.get(mapId);
        if (!alive) return;

        setMapTitle(dto.title || 'Mind Map');
        gh.setRepo(String(dto.githubRepo || ''));
        gh.setBranch(String(dto.githubBranch || 'main'));
        setNodes(dto.nodes || []);
        setEdges(dto.edges || []);
        baselineRef.current = {
          nodes: (dto.nodes || []).map((n) => ({ ...n })),
          edges: (dto.edges || []).map((e) => ({ ...e })),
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
        if (e?.status === 403 || e?.status === 404) {
          setAndCacheMapId(null);
          setMapTitle('Mind Map');
          gh.setRepo('');
          gh.setBranch('main');
          setCollaborators([]);
          setUiMessage('You no longer have access to that map.');
          setPickerOpen(true);
        } else {
          setUiError(e?.message || 'Failed to load map.');
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [mapId, setNodes, setEdges, setAndCacheMapId, gh.setRepo, gh.setBranch]);

  const saveMapSettings = useCallback(async () => {
    if (!mapId) return;
    setSavingMapSettings(true);
    setUiError('');
    setUiMessage('');
    try {
      const dto = await MindMapAPI.updateSettings(mapId, {
        githubRepo: String(gh.repo || '').trim(),
        githubBranch: String(gh.branch || '').trim() || 'main',
      });
      gh.setRepo(String(dto?.githubRepo || ''));
      gh.setBranch(String(dto?.githubBranch || 'main'));
      setUiMessage('Map GitHub context saved.');
    } catch (e) {
      setUiError(e?.message || 'Failed to save map GitHub context.');
    } finally {
      setSavingMapSettings(false);
    }
  }, [mapId, gh.repo, gh.branch, gh.setRepo, gh.setBranch]);

  const handleGithubRepoSelect = useCallback(async (nextRepoRaw) => {
    gh.selectRepo(nextRepoRaw);
    const normalized = String(nextRepoRaw || '').trim();
    const matched = gh.repos.find((r) => r.fullName === normalized);
    const nextBranch = matched?.defaultBranch || gh.branch || 'main';
    try {
      if (!mapId) return;
      const dto = await MindMapAPI.updateSettings(mapId, {
        githubRepo: normalized,
        githubBranch: nextBranch,
      });
      gh.setRepo(String(dto?.githubRepo || normalized));
      gh.setBranch(String(dto?.githubBranch || nextBranch));
      setUiMessage('Map GitHub context saved.');
    } catch (e) {
      setUiError(e?.message || 'Failed to persist GitHub repository selection.');
    }
  }, [gh, mapId]);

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
  const onAddNode = useCallback(async (payload) => {
    if (!mapId) return;
    setUiError('');
    try {
      await MindMapAPI.addNode(mapId, payload || {});
      const fresh = await MindMapAPI.get(mapId);
      setNodes(fresh.nodes || []);
      setEdges(fresh.edges || []);
    } catch (e) {
      setUiError(e?.message || 'Failed to add node.');
    }
  }, [mapId, setEdges, setNodes]);
  const onUpdateNode = useCallback(async (id, patch) => {
    if (!mapId || id == null) return;
    setUiError('');
    try {
      const updated = await MindMapAPI.updateNode(mapId, id, patch || {});
      setNodes((prev) => prev.map((n) => (String(n.id) === String(id) ? { ...n, ...updated, _pending: false } : n)));
    } catch (e) {
      setUiError(e?.message || 'Failed to update node.');
    }
  }, [mapId, setNodes]);
  const onDeleteNode = useCallback(async (id) => {
    if (!mapId || id == null) return;
    setUiError('');
    try {
      await MindMapAPI.deleteNode(mapId, id);
      setNodes((prev) => prev.filter((n) => String(n.id) !== String(id)));
      setEdges((prev) => prev.filter((e) => String(e.fromId) !== String(id) && String(e.toId) !== String(id)));
    } catch (e) {
      setUiError(e?.message || 'Failed to delete node.');
    }
  }, [mapId, setEdges, setNodes]);
  const onToolbarAddNode = useCallback(() => {
    if (!mapId) return;
    const last = Array.isArray(nodes) && nodes.length ? nodes[nodes.length - 1] : null;
    const x = Math.round((last?.x ?? 0) + 220);
    const y = Math.round(last?.y ?? 0);
    onAddNode({ text: 'New Node', x, y, parentId: null });
  }, [mapId, nodes, onAddNode]);

  const onAddEdge = useCallback(
    ({ fromId, toId }) => {
      if (!mapId) return;
      addEdgeWS({ fromId, toId });
    },
    [mapId, addEdgeWS]
  );

  const onSave = useCallback(async () => {
    if (!mapId) return;
    setUiError('');
    setUiMessage('');
    try {
      const prevNodes = baselineRef.current.nodes || [];
      const prevEdges = baselineRef.current.edges || [];
      const nextNodes = nodes || [];
      const nextEdges = edges || [];

      const fresh = await MindMapAPI.saveDiff(mapId, {
        prevNodes,
        prevEdges,
        nextNodes,
        nextEdges,
      });

      setNodes(fresh.nodes || []);
      setEdges(fresh.edges || []);
      baselineRef.current = {
        nodes: (fresh.nodes || []).map((n) => ({ ...n })),
        edges: (fresh.edges || []).map((e) => ({ ...e })),
      };

      setUiMessage('Map saved.');
      if (pickerOpen) refreshMapsList();
    } catch (e) {
      setUiError(e?.message || 'Failed to save map.');
    }
  }, [mapId, nodes, edges, setNodes, setEdges, pickerOpen, refreshMapsList]);

  const onShare = useCallback(async () => {
    if (!mapId) return;
    setUiError('');
    setUiMessage('');
    try {
      const res = await MindMapAPI.setShare(mapId, true);
      if (res?.shareUrlPath) {
        const url = buildShareUrl(res);
        let copied = false;
        try {
          await navigator.clipboard.writeText(url);
          copied = true;
        } catch {}
        setUiMessage(copied ? 'Share link copied.' : 'Share link ready.');
        // Optional: you could also open a new tab automatically, but I left behavior unchanged.
      } else if (res?.message) {
        setUiMessage(res.message);
      } else {
        setUiError('Unexpected response from share endpoint.');
        console.error('Unexpected /share response:', res);
      }
    } catch (e) {
      if (e?.status === 401) setUiError('Please sign in to share this map.');
      else if (e?.status === 403) setUiError('You don’t have permission to share this map.');
      else setUiError(e?.message || 'Failed to share map.');
    }
  }, [mapId]);

  const onRevoke = useCallback(async () => {
    if (!mapId) return;
    setUiError('');
    setUiMessage('');
    try {
      const res = await MindMapAPI.revokeShare(mapId);
      setUiMessage(res?.message || 'Share revoked.');
    } catch (e) {
      if (e?.status === 403) setUiError('You don’t have permission on this map.');
      else setUiError(e?.message || 'Failed to revoke share.');
    }
  }, [mapId]);

  const onExport = useCallback(async () => {
    if (!mapId) return;
    setUiError('');
    setUiMessage('');
    try {
      const md = await MindMapAPI.exportMarkdown(mapId);
      const blob = new Blob([md], { type: 'text/markdown' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'mindmap.md';
      a.click();
      URL.revokeObjectURL(url);
      setUiMessage('Exported mindmap.md');
    } catch (e) {
      if (e?.status === 403) setUiError('You don’t have permission to export this map.');
      else setUiError(e?.message || 'Export failed.');
    }
  }, [mapId]);

  const renameCurrent = useCallback(async () => {
    if (!mapId) return;
    setUiError('');
    setUiMessage('');

    const newTitle = window.prompt('Rename map to:', mapTitle || '');
    if (newTitle == null) return;
    const trimmed = newTitle.trim();
    if (!trimmed) {
      setUiMessage('Title unchanged.');
      return;
    }
    try {
      const dto = await MindMapAPI.updateTitle(mapId, trimmed);
      setMapTitle(dto.title || trimmed);
      setUiMessage('Map renamed.');
      refreshMapsList();
    } catch (e) {
      setUiError(e?.message || 'Failed to rename map.');
    }
  }, [mapId, mapTitle, refreshMapsList]);

  const deleteCurrent = useCallback(async () => {
    if (!mapId) return;
    setUiError('');
    setUiMessage('');

    const ok = window.confirm('Delete this map permanently? This cannot be undone.');
    if (!ok) return;
    try {
      await MindMapAPI.delete(mapId);
      setUiMessage('Map deleted.');
      setAndCacheMapId(null);
      setMapTitle('Mind Map');
      gh.setRepo('');
      gh.setBranch('main');
      setCollaborators([]);
      setPickerOpen(true);
      refreshMapsList();
    } catch (e) {
      setUiError(e?.message || 'Failed to delete map.');
    }
  }, [mapId, refreshMapsList, setAndCacheMapId, gh]);

  const handleRenameInPicker = useCallback(
    async (m) => {
      setUiError('');
      setUiMessage('');

      const newTitle = window.prompt('Rename map to:', m.title || '');
      if (newTitle == null) return;
      const trimmed = newTitle.trim();
      if (!trimmed) return;
      try {
        await MindMapAPI.updateTitle(m.id, trimmed);
        setUiMessage('Map renamed.');
        await refreshMapsList();
        if (m.id === mapId) setMapTitle(trimmed);
      } catch (e) {
        setUiError(e?.message || 'Failed to rename map.');
      }
    },
    [mapId, refreshMapsList]
  );

  const handleDeleteInPicker = useCallback(
    async (m) => {
      setUiError('');
      setUiMessage('');

      const ok = window.confirm(`Delete “${m.title}”? This cannot be undone.`);
      if (!ok) return;
      try {
        await MindMapAPI.delete(m.id);
        setUiMessage('Map deleted.');
        await refreshMapsList();
        if (m.id === mapId) {
          setAndCacheMapId(null);
          setMapTitle('Mind Map');
          setCollaborators([]);
        }
      } catch (e) {
        setUiError(e?.message || 'Failed to delete map.');
      }
    },
    [mapId, refreshMapsList, setAndCacheMapId]
  );

  const openPicker = useCallback(() => setPickerOpen(true), []);
  const closePicker = useCallback(() => setPickerOpen(false), []);
  const selectMap = useCallback(
    (m) => {
      setAndCacheMapId(m.id);
      setPickerOpen(false);
      setUiError('');
      setUiMessage('');
    },
    [setAndCacheMapId]
  );

  const createMap = useCallback(async () => {
    setUiError('');
    setUiMessage('');
    try {
      const id = await createDefault();
      setPickerOpen(false);
      setUiMessage('New map created.');
      await refreshMapsList();
      return id;
    } catch (e) {
      setUiError(e?.message || 'Failed to create map.');
    }
  }, [createDefault, refreshMapsList]);

  const collaboratorPreview = collaborators.slice(0, 3);

  // Close popovers on outside click or Escape
  useEffect(() => {
    if (!showSettings && !showCollaborators) return;
    const onDocClick = (e) => {
      const card = settingsCardRef.current;
      const gear = gearBtnRef.current;
      const collabCard = collaboratorsCardRef.current;
      const collabBtn = collaboratorsBtnRef.current;
      const target = e.target;
      if (card && card.contains(target)) return;
      if (gear && gear.contains(target)) return;
      if (collabCard && collabCard.contains(target)) return;
      if (collabBtn && collabBtn.contains(target)) return;
      setShowSettings(false);
      setShowCollaborators(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setShowSettings(false);
        setShowCollaborators(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [showCollaborators, showSettings]);

  const Banner = () =>
    uiError || uiMessage ? (
      <div
        className={`mmt-banner ${uiError ? 'mmt-banner--error' : 'mmt-banner--info'}`}
        role={uiError ? 'alert' : 'status'}
        style={{ marginTop: 8 }}
      >
        {uiError || uiMessage}
      </div>
    ) : null;

  return (
    <div className="mind-map-section" role="tabpanel" aria-labelledby="tab-mind-map">
      <div className="mmt-toolbar">
        <div className="mmt-title">
          <h2 className="mmt-title__text">{mapTitle}</h2>
          <div className="mmt-title__meta" aria-live="polite">
            <span title="WebSocket status">WS: {status}</span>
            <span title="Connected peers">Peers: {peers.length}</span>
            {!!mapId && (
              <>
                <button
                  type="button"
                  className="mmt-meta-btn"
                  onClick={onToolbarAddNode}
                >
                  Add Node
                </button>
                <div className="mmt-collabMenu">
                  <button
                    ref={collaboratorsBtnRef}
                    type="button"
                    className={`mmt-meta-btn mmt-meta-btn--collab ${showCollaborators ? 'is-open' : ''}`}
                    aria-haspopup="dialog"
                    aria-expanded={showCollaborators}
                    onClick={() => {
                      setShowCollaborators((v) => !v);
                      setShowSettings(false);
                    }}
                  >
                    <span>Collaborators</span>
                    <span className="mmt-collabBadge">{collaborators.length}</span>
                    {collaboratorPreview.length > 0 && (
                      <span className="mmt-collabStack" aria-hidden="true">
                        {collaboratorPreview.map((c) => {
                          const label = String(c?.name || c?.email || '?').trim();
                          const initial = label.charAt(0).toUpperCase() || '?';
                          return (
                            <span key={c.userId} className="mmt-collabStackItem">
                              {c.avatarUrl ? <img src={c.avatarUrl} alt="" /> : <span>{initial}</span>}
                            </span>
                          );
                        })}
                      </span>
                    )}
                  </button>

                  {showCollaborators && !!mapId && (
                    <div
                      ref={collaboratorsCardRef}
                      className="mmt-collabDropdown"
                      role="dialog"
                      aria-label="Collaborators"
                    >
                      <div className="mmt-collabDropdownHeader">
                        <div>
                          <div className="mmt-collabDropdownEyebrow">Map Access</div>
                          <h3 className="mmt-collabDropdownTitle">Collaborators</h3>
                        </div>
                        <div className="mmt-collabDropdownCount">
                          {collaborators.length} {collaborators.length === 1 ? 'person' : 'people'}
                        </div>
                      </div>
                      <CollaboratorsPanel
                        mapId={mapId}
                        currentCollaborators={collaborators}
                        onChange={refreshCollaborators}
                        hideToggle
                        className="mmt-collabCard"
                      />
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
          <Banner />
        </div>

        {!isDesktop ? (
          <div className="mmt-settings">
            <button
              ref={gearBtnRef}
              type="button"
              className="mmt-gear-btn"
              aria-haspopup="dialog"
              aria-expanded={showSettings}
              aria-label={showSettings ? 'Hide settings' : 'Show settings'}
              onClick={() => setShowSettings((v) => !v)}
            >
              <svg viewBox="0 0 24 24" className="mmt-gear-icon" aria-hidden="true">
                <path d="M12 8a4 4 0 100 8 4 4 0 000-8zm9.4 4a7.53 7.53 0 00-.06-.99l2.12-1.65-2-3.46-2.5.64a7.7 7.7 0 00-1.7-.99l-.38-2.57H9.12l-.38 2.57c-.6.24-1.16.56-1.7.99l-2.5-.64-2 3.46L4.66 11c-.04.33-.06.66-.06 1 0 .34.02.67.06 1l-2.12 1.65 2 3.46 2.5-.64c.54.42 1.1.75 1.7.99l.38 2.57h5.08l.38-2.57c.6-.24 1.16-.57 1.7-.99l2.5.64 2-3.46L21.34 13c.04-.33.06-.66.06-1z" />
              </svg>
            </button>

            {showSettings && (
              <div ref={settingsCardRef} className="mmt-settings-card" role="dialog" aria-label="Mind map settings">
                <div className="mmt-actions">
                  <button className="mmt-btn" onClick={openPicker}>
                    My Maps
                  </button>
                  {!mapId && (
                    <button className="mmt-btn" onClick={createMap}>
                      Create Map
                    </button>
                  )}

                  {!!mapId && (
                    <>
                      <button className="mmt-btn" onClick={onSave}>
                        Save
                      </button>
                      <button className="mmt-btn" onClick={renameCurrent}>
                        Rename
                      </button>
                        <button className="mmt-btn mmt-btn--danger" onClick={deleteCurrent}>
                          Delete
                        </button>
                      <div className="mmt-divider" />
                      <div className="mmt-fieldset">
                        <h4 className="mmt-subtitle">GitHub Context</h4>
                        <div className="mmt-github-state">
                          {gh.connected ? `Connected as ${gh.login || 'GitHub user'}` : 'GitHub not connected'}
                        </div>
                        <label className="mmt-field-label" htmlFor="map-github-repo-mobile">Repository</label>
                        <select
                          id="map-github-repo-mobile"
                          className="mmt-input"
                          value={gh.repo}
                          onChange={(e) => handleGithubRepoSelect(e.target.value)}
                          disabled={!gh.connected || gh.isLoadingRepos}
                        >
                          {gh.repo && !gh.repos.some((r) => r.fullName === gh.repo) && (
                            <option value={gh.repo}>{gh.repo}</option>
                          )}
                          <option value="">
                            {!gh.connected
                              ? 'Connect GitHub first'
                              : gh.isLoadingRepos
                                ? 'Loading repositories...'
                                : 'Select a repository'}
                          </option>
                          {gh.repos.map((r) => (
                            <option key={r.fullName} value={r.fullName}>
                              {r.fullName}{r.privateRepo ? ' (private)' : ''}
                            </option>
                          ))}
                        </select>
                        <label className="mmt-field-label" htmlFor="map-github-branch-mobile">Branch</label>
                        <input
                          id="map-github-branch-mobile"
                          className="mmt-input"
                          type="text"
                          placeholder="main"
                          value={gh.branch}
                          onChange={(e) => gh.setBranch(e.target.value)}
                        />
                        <div className="mmt-actions mmt-actions--github">
                          <button className="mmt-btn" onClick={gh.connect} disabled={gh.isConnecting || gh.isLoadingStatus}>
                            {gh.connected ? 'Reconnect GitHub' : 'Connect GitHub'}
                          </button>
                          <button className="mmt-btn" onClick={gh.saveRepoSettings} disabled={!gh.connected || gh.isSavingRepo}>
                            {gh.isSavingRepo ? 'Saving…' : 'Save Repo Settings'}
                          </button>
                          <button className="mmt-btn" onClick={gh.disconnect} disabled={!gh.connected || gh.isDisconnecting}>
                            {gh.isDisconnecting ? 'Disconnecting…' : 'Disconnect'}
                          </button>
                        </div>
                        <button className="mmt-btn" onClick={saveMapSettings} disabled={savingMapSettings}>
                          {savingMapSettings ? 'Saving…' : 'Save GitHub Context'}
                        </button>
                      </div>
                      <div className="mmt-divider" />
                      <button className="mmt-btn" onClick={onShare}>
                        Share
                      </button>
                      <button className="mmt-btn" onClick={onRevoke}>
                        Revoke Share
                      </button>
                      <button className="mmt-btn" onClick={onExport}>
                        Export Markdown
                      </button>
                      <div className="mmt-divider" />
                      <button
                        className="mmt-btn"
                        onClick={() => {
                          setAndCacheMapId(null);
                          setMapTitle('Mind Map');
                          gh.setRepo('');
                          gh.setBranch('main');
                          setCollaborators([]);
                          setPickerOpen(true);
                          setUiMessage('Select a map to open…');
                          setUiError('');
                        }}
                      >
                        Close Map
                      </button>
                    </>
                  )}
                </div>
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
              onClick={() => setShowSettings((v) => !v)}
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
                  <button className="mmt-btn" onClick={openPicker}>
                    My Maps
                  </button>
                  {!mapId && (
                    <button className="mmt-btn" onClick={createMap}>
                      Create Map
                    </button>
                  )}

                  {!!mapId && (
                    <>
                      <button className="mmt-btn" onClick={onSave}>
                        Save
                      </button>
                      <button className="mmt-btn" onClick={renameCurrent}>
                        Rename
                      </button>
                      <button className="mmt-btn mmt-btn--danger" onClick={deleteCurrent}>
                        Delete
                      </button>
                      <div className="mmt-divider" />
                      <div className="mmt-fieldset">
                        <h4 className="mmt-subtitle">GitHub Context</h4>
                        <div className="mmt-github-state">
                          {gh.connected ? `Connected as ${gh.login || 'GitHub user'}` : 'GitHub not connected'}
                        </div>
                        <label className="mmt-field-label" htmlFor="map-github-repo-desktop">Repository</label>
                        <select
                          id="map-github-repo-desktop"
                          className="mmt-input"
                          value={gh.repo}
                          onChange={(e) => handleGithubRepoSelect(e.target.value)}
                          disabled={!gh.connected || gh.isLoadingRepos}
                        >
                          {gh.repo && !gh.repos.some((r) => r.fullName === gh.repo) && (
                            <option value={gh.repo}>{gh.repo}</option>
                          )}
                          <option value="">
                            {!gh.connected
                              ? 'Connect GitHub first'
                              : gh.isLoadingRepos
                                ? 'Loading repositories...'
                                : 'Select a repository'}
                          </option>
                          {gh.repos.map((r) => (
                            <option key={r.fullName} value={r.fullName}>
                              {r.fullName}{r.privateRepo ? ' (private)' : ''}
                            </option>
                          ))}
                        </select>
                        <label className="mmt-field-label" htmlFor="map-github-branch-desktop">Branch</label>
                        <input
                          id="map-github-branch-desktop"
                          className="mmt-input"
                          type="text"
                          placeholder="main"
                          value={gh.branch}
                          onChange={(e) => gh.setBranch(e.target.value)}
                        />
                        <div className="mmt-actions mmt-actions--github">
                          <button className="mmt-btn" onClick={gh.connect} disabled={gh.isConnecting || gh.isLoadingStatus}>
                            {gh.connected ? 'Reconnect GitHub' : 'Connect GitHub'}
                          </button>
                          <button className="mmt-btn" onClick={gh.saveRepoSettings} disabled={!gh.connected || gh.isSavingRepo}>
                            {gh.isSavingRepo ? 'Saving…' : 'Save Repo Settings'}
                          </button>
                          <button className="mmt-btn" onClick={gh.disconnect} disabled={!gh.connected || gh.isDisconnecting}>
                            {gh.isDisconnecting ? 'Disconnecting…' : 'Disconnect'}
                          </button>
                        </div>
                        <button className="mmt-btn" onClick={saveMapSettings} disabled={savingMapSettings}>
                          {savingMapSettings ? 'Saving…' : 'Save GitHub Context'}
                        </button>
                      </div>
                      <div className="mmt-divider" />
                      <button className="mmt-btn" onClick={onShare}>
                        Share
                      </button>
                      <button className="mmt-btn" onClick={onRevoke}>
                        Revoke Share
                      </button>
                      <button className="mmt-btn" onClick={onExport}>
                        Export Markdown
                      </button>
                      <div className="mmt-divider" />
                      <button
                        className="mmt-btn"
                        onClick={() => {
                          setAndCacheMapId(null);
                          setMapTitle('Mind Map');
                          gh.setRepo('');
                          gh.setBranch('main');
                          setCollaborators([]);
                          setPickerOpen(true);
                          setUiMessage('Select a map to open…');
                          setUiError('');
                        }}
                      >
                        Close Map
                      </button>
                    </>
                  )}
                </div>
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
          mapId={mapId}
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
