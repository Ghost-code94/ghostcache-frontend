import React, { useEffect, useState } from 'react';
import { listAcceptedConnections, addCollaborator, removeCollaborator } from '../../api/mindmap';
import { toast } from 'react-toastify';

const TOAST_CONTAINER_ID = 'root-toaster';

export default function CollaboratorsPanel({ mapId, currentCollaborators = [], onChange }) {
  const [open, setOpen] = useState(false);
  const [connections, setConnections] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    (async () => {
      try {
        const list = await listAcceptedConnections();
        setConnections(list);
      } catch (e) {
        toast.error(e?.message || 'Failed to load connections', { containerId: TOAST_CONTAINER_ID });
      }
    })();
  }, [open]);

  const alreadyOnMap = new Set(currentCollaborators.map(c => c.userId));

  const handleAdd = async (u, role) => {
    if (!mapId) return;
    setBusy(true);
    try {
      await addCollaborator(mapId, u.id, role);
      toast.success(`Added ${u.name || u.email} as ${role}.`, { containerId: TOAST_CONTAINER_ID });
      onChange?.(); // let parent refresh list if needed
    } catch (e) {
      toast.error(e?.message || 'Failed to add collaborator', { containerId: TOAST_CONTAINER_ID });
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (u) => {
    if (!mapId) return;
    setBusy(true);
    try {
      await removeCollaborator(mapId, u.userId);
      toast.success(`Removed ${u.name || u.email}.`, { containerId: TOAST_CONTAINER_ID });
      onChange?.();
    } catch (e) {
      toast.error(e?.message || 'Failed to remove collaborator', { containerId: TOAST_CONTAINER_ID });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <button onClick={() => setOpen(v => !v)}>{open ? 'Close' : 'Collaborators'}</button>

      {open && (
        <div style={{ marginTop: 12, border: '1px solid #eee', borderRadius: 8, padding: 12 }}>
          <div style={{ fontWeight: 600, marginBottom: 8 }}>Accepted connections</div>
          {connections.length === 0 ? (
            <div style={{ opacity: 0.7 }}>No accepted connections yet.</div>
          ) : (
            <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
              {connections.map(u => {
                const onMap = alreadyOnMap.has(u.id);
                return (
                  <li key={u.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0' }}>
                    {u.avatarUrl && (
                      <img src={u.avatarUrl} alt="" width={24} height={24} style={{ borderRadius: 999 }} />
                    )}
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 600 }}>{u.name || u.email}</div>
                      {u.name && <div style={{ fontSize: 12, opacity: 0.7 }}>{u.email}</div>}
                    </div>

                    {onMap ? (
                      <button disabled={busy} onClick={() => handleRemove({ userId: u.id, name: u.name, email: u.email })}>
                        Remove
                      </button>
                    ) : (
                      <>
                        <button disabled={busy} onClick={() => handleAdd(u, 'viewer')}>Add Viewer</button>
                        <button disabled={busy} onClick={() => handleAdd(u, 'commenter')}>Add Commenter</button>
                        <button disabled={busy} onClick={() => handleAdd(u, 'editor')}>Add Editor</button>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {currentCollaborators.length > 0 && (
            <>
              <div style={{ fontWeight: 600, marginTop: 12 }}>Current collaborators</div>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                {currentCollaborators.map(c => (
                  <li key={c.userId} style={{ display: 'flex', gap: 8, padding: '4px 0' }}>
                    <span style={{ flex: 1 }}>{c.name || c.email || c.userId}</span>
                    <span style={{ opacity: 0.7 }}>{String(c.role).toLowerCase?.() || c.role}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
