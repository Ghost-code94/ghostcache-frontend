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
      onChange?.();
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
    <div className="collab-panel">
      <button className="collab-toggle" onClick={() => setOpen(v => !v)}>
        {open ? 'Close' : 'Collaborators'}
      </button>

      {open && (
        <div className="collab-card">
          <div className="collab-heading">Accepted connections</div>

          {connections.length === 0 ? (
            <div className="collab-empty">No accepted connections yet.</div>
          ) : (
            <ul className="collab-list">
              {connections.map(u => {
                const onMap = alreadyOnMap.has(u.id);
                return (
                  <li key={u.id} className="collab-item">
                    {u.avatarUrl && (
                      <img
                        src={u.avatarUrl}
                        alt=""
                        width={24}
                        height={24}
                        className="collab-avatar"
                      />
                    )}

                    <div className="collab-ident">
                      <span className="collab-name">{u.name || u.email}</span>
                      {u.name && <span className="collab-email">{u.email}</span>}
                    </div>

                    {onMap ? (
                      <div className="collab-actions">
                        <button
                          className="mmt-btn"
                          disabled={busy}
                          onClick={() => handleRemove({ userId: u.id, name: u.name, email: u.email })}
                        >
                          Remove
                        </button>
                      </div>
                    ) : (
                      <div className="collab-actions">
                        <button className="mmt-btn" disabled={busy} onClick={() => handleAdd(u, 'viewer')}>Add Viewer</button>
                        <button className="mmt-btn" disabled={busy} onClick={() => handleAdd(u, 'commenter')}>Add Commenter</button>
                        <button className="mmt-btn" disabled={busy} onClick={() => handleAdd(u, 'editor')}>Add Editor</button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {currentCollaborators.length > 0 && (
            <>
              <div className="collab-heading" style={{ marginTop: 12 }}>Current collaborators</div>
              <ul className="collab-list">
                {currentCollaborators.map(c => (
                  <li key={c.userId} className="collab-item collab-item--compact">
                    <span className="collab-name">{c.name || c.email || c.userId}</span>
                    <span className="collab-role">{String(c.role).toLowerCase?.() || c.role}</span>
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
