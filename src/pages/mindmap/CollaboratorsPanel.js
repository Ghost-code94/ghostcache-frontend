import React, { useEffect, useState, useContext } from 'react';
import { listAcceptedConnections, addCollaborator, removeCollaborator } from '../../api/mindmap';
import { toast } from 'react-toastify';
import { WebSocketContext } from '../../context/WebSocketContext'; // ⬅️ new

const TOAST_CONTAINER_ID = 'root-toaster';

/* ------- Small, local Avatar with robust fallback ------- */
function hashToHsl(seed = 'x') {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) % 360;
  // pleasant palette; fixed s/l so text stays readable
  return `hsl(${h}, 60%, 35%)`;
}
function getInitials(nameOrEmail = '') {
  const s = String(nameOrEmail).trim();
  if (!s) return '•';
  // if email, take first letter of localpart
  if (s.includes('@') && !/\s/.test(s)) return s[0].toUpperCase();
  // otherwise take first char of first 2 words
  const parts = s.split(/\s+/).filter(Boolean);
  const a = parts[0]?.[0] || '';
  const b = parts[1]?.[0] || '';
  return (a + b).toUpperCase();
}
function withBust(url, bust) {
  if (!url) return url;
  if (!bust) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}cb=${encodeURIComponent(bust)}`;
}
function Avatar({ user, size = 24, className = '' }) {
  const { cacheBustValues } = useContext(WebSocketContext) || {};
  const [showImg, setShowImg] = useState(Boolean(user?.avatarUrl));
  const src = withBust(user?.avatarUrl, cacheBustValues?.avatars);

  const initials = getInitials(user?.name || user?.email || user?.id);
  const bg = hashToHsl(user?.id || user?.email || user?.name || '');

  return (
    <div
      className={`collab-avatar-wrap ${className}`}
      style={{ width: size, height: size, minWidth: size, minHeight: size }}
      aria-hidden="true"
    >
      {showImg && src ? (
        <img
          src={src}
          alt={user?.name || user?.email || 'User'}
          width={size}
          height={size}
          className="collab-avatar"
          onError={() => setShowImg(false)} // ⬅️ fallback if broken
        />
      ) : (
        <div
          className="collab-avatar-fallback"
          style={{ background: bg, width: size, height: size, lineHeight: `${size}px` }}
          title={user?.name || user?.email || 'User'}
        >
          {initials}
        </div>
      )}
    </div>
  );
}
/* -------------------------------------------------------- */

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
                    <Avatar user={u} size={24} /> {/* ⬅️ was <img .../> */}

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
