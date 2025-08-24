import React, { useEffect, useState, useCallback, useRef } from 'react';
import MindMapCanvas from './MindMapCanvas';
import MyMapsPicker from './MyMapsPicker';
import CollaboratorsPanel from './CollaboratorsPanel';
import { MindMapAPI, buildShareUrl, listAccessibleMaps, listCollaborators as apiListCollaborators } from '../../api/mindmap';
import { useMindMapSocket } from '../../hooks/useMindMapSocket';
import { toast } from 'react-toastify';

const STORAGE_KEY = 'mindmap.defaultMapId';
const TOAST_CONTAINER_ID = 'root-toaster';

export default function MindMapTabPanel() {
  const [mapId, setMapId] = useState(() => {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? Number(raw) : null;
  });
  const [pickerOpen, setPickerOpen] = useState(() => !localStorage.getItem(STORAGE_KEY));
  const [mapsList, setMapsList] = useState([]);
  const [mapTitle, setMapTitle] = useState('Mind Map'); // current title

  // 🔹 collaborators state
  const [collaborators, setCollaborators] = useState([]);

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

  /* ---------- load list when picker opens ---------- */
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

  /* ---------- hydrate selected map (and collaborators) ---------- */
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

        // Prefer collaborators from DTO if present; otherwise try API helper.
        if (Array.isArray(dto.collaborators)) {
          setCollaborators(dto.collaborators);
        } else if (typeof apiListCollaborators === 'function') {
          try {
            const list = await apiListCollaborators(mapId);
            if (alive) setCollaborators(Array.isArray(list) ? list : []);
          } catch {
            // silently ignore if route not available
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

  // 🔁 manual refresh in response to add/remove from panel
  const refreshCollaborators = useCallback(async () => {
    if (!mapId) return;
    // If your GET /api/maps/{id} returns collaborators, prefer that:
    try {
      const dto = await MindMapAPI.get(mapId);
      if (Array.isArray(dto.collaborators)) {
        setCollaborators(dto.collaborators);
        return;
      }
    } catch {
      // fall through to the dedicated route if present
    }
    // Otherwise try dedicated listCollaborators (if you exported it)
    if (typeof apiListCollaborators === 'function') {
      try {
        const list = await apiListCollaborators(mapId);
        setCollaborators(Array.isArray(list) ? list : []);
      } catch {
        // keep current collaborators if route missing
      }
    }
  }, [mapId]);

  /* ---------- editing ---------- */
  const onAddNode    = useCallback((payload)   => addNode(payload),        [addNode]);
  const onUpdateNode = useCallback((id, patch) => updateNode(id, patch),   [updateNode]);
  const onDeleteNode = useCallback((id)        => deleteNode(id),          [deleteNode]);

  const onAddEdge = useCallback(async ({ fromId, toId }) => {
    if (!mapId) return;
    const dup = edges.some(e =>
      (e.fromId === fromId && e.toId === toId) ||
      (e.fromId === toId && e.toId === fromId)
    );
    if (dup || fromId === toId) return;

    if (typeof addEdgeWS === 'function') {
      setEdges(prev => [...prev, { id: `tmp-${fromId}-${toId}`, fromId, toId }]);
      try {
        await addEdgeWS({ fromId, toId });
      } catch (e) {
        setEdges(prev => prev.filter(e2 => e2.id !== `tmp-${fromId}-${toId}`));
        toast.error(e?.message || 'Failed to add edge', { containerId: TOAST_CONTAINER_ID });
      }
      return;
    }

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

  /* ---------- save ---------- */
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
      // keep list fresh so updatedAt/title reflect changes
      if (pickerOpen) refreshMapsList();
    } catch (e) {
      toast.error(e?.message || 'Failed to save map', { containerId: TOAST_CONTAINER_ID });
    }
  }, [mapId, nodes, edges, setNodes, setEdges, pickerOpen, refreshMapsList]);

  /* ---------- share/revoke/export ---------- */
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
        // eslint-disable-next-line no-console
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

  /* ---------- rename / delete (current map) ---------- */
  const renameCurrent = useCallback(async () => {
    if (!mapId) return;
    const newTitle = window.prompt('Rename map to:', mapTitle || '');
    if (newTitle == null) return; // cancelled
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

  /* ---------- picker actions (per-map rename/delete) ---------- */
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

  /* ---------- picker open/close/select ---------- */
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

  return (
    <div className="mind-map-section" role="tabpanel" aria-labelledby="tab-mind-map">
      <div style={{ display:'flex', gap:12, alignItems:'center', marginBottom:12, flexWrap:'wrap' }}>
        <h2 style={{ margin: 0 }}>{mapTitle}</h2>
        <span style={{ opacity: 0.7 }}>WS: {status}</span>
        <span style={{ opacity: 0.7 }}>Peers: {peers.length}</span>
        <button onClick={openPicker}>My Maps</button>

        {/* 🔹 Collaborators UI (works even if only add/remove is needed) */}
        {!!mapId && (
          <CollaboratorsPanel
            mapId={mapId}
            currentCollaborators={collaborators}
            onChange={refreshCollaborators}
          />
        )}

        {!!mapId && (
          <>
            <button onClick={onSave}>Save</button>
            <button onClick={renameCurrent}>Rename</button>
            <button onClick={deleteCurrent}>Delete</button>
            <button onClick={onShare}>Share</button>
            <button onClick={onRevoke}>Revoke Share</button>
            <button onClick={onExport}>Export Markdown</button>
            <button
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
