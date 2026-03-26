import React, { useEffect, useState, useContext } from 'react';
import { addCollaborator, removeCollaborator } from '../../api/mindmap';
import { WebSocketContext } from '../../context/WebSocketContext';
import { refreshAcceptedConnectionsCached } from '../../utils/acceptedConnectionsCache';

/* ------- Small, local Avatar with robust fallback ------- */
function hashToHsl(seed = 'x') {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) % 360;
  return `hsl(${h}, 60%, 35%)`;
}
function getInitials(nameOrEmail = '') {
  const s = String(nameOrEmail).trim();
  if (!s) return '•';
  if (s.includes('@') && !/\s/.test(s)) return s[0].toUpperCase();
  const parts = s.split(/\s+/).filter(Boolean);
  const a = parts[0]?.[0] || '';
  const b = parts[1]?.[0] || '';
  return (a + b).toUpperCase();
}
function getDisplayName(user = {}) {
  const named = String(user?.name || '').trim();
  if (named) return named;
  const email = String(user?.email || '').trim();
  if (email.includes('@')) return email.split('@')[0];
  return email || String(user?.id || user?.userId || 'User');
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

  const initials = getInitials(getDisplayName(user));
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
          onError={() => setShowImg(false)}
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

export default function CollaboratorsPanel({
  mapId,
  currentCollaborators = [],
  onChange,
  hideToggle = false,
  className = '',
  canManage = true,
}) {
  const [open, setOpen] = useState(false);
  const [connections, setConnections] = useState([]);
  const [busy, setBusy] = useState(false);

  // inline feedback (replaces toasts)
  const [uiError, setUiError] = useState('');
  const [uiMessage, setUiMessage] = useState('');

  // auto-clear message/error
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

  useEffect(() => {
    if (!open && !hideToggle) return;

    let alive = true;
    (async () => {
      setUiError('');
      setUiMessage('');
      try {
        const list = await refreshAcceptedConnectionsCached();
        if (!alive) return;
        setConnections(Array.isArray(list) ? list : []);
      } catch (e) {
        if (!alive) return;
        setUiError(e?.message || 'Failed to load connections.');
      }
    })();

    return () => {
      alive = false;
    };
  }, [hideToggle, open]);

  const alreadyOnMap = new Set(currentCollaborators.map((c) => c.userId));

  const handleAdd = async (u, role) => {
    if (!mapId) return;
    setBusy(true);
    setUiError('');
    setUiMessage('');
    try {
      await addCollaborator(mapId, u.id, role);
      setUiMessage(`Added ${u.name || u.email} as ${role}.`);
      onChange?.();
    } catch (e) {
      setUiError(e?.message || 'Failed to add collaborator.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (u) => {
    if (!mapId) return;
    setBusy(true);
    setUiError('');
    setUiMessage('');
    try {
      await removeCollaborator(mapId, u.userId);
      setUiMessage(`Removed ${u.name || u.email}.`);
      onChange?.();
    } catch (e) {
      setUiError(e?.message || 'Failed to remove collaborator.');
    } finally {
      setBusy(false);
    }
  };

  const renderCard = () => (
    <div className={`collab-card ${className}`.trim()}>
          {(uiError || uiMessage) && (
            <div
              className={`collab-banner ${uiError ? 'collab-banner--error' : 'collab-banner--info'}`}
              role={uiError ? 'alert' : 'status'}
              style={{ marginBottom: 8 }}
            >
              {uiError || uiMessage}
            </div>
          )}

          {canManage && (
            <>
              <div className="collab-heading">Accepted connections</div>

              {connections.length === 0 ? (
                <div className="collab-empty">No accepted connections yet.</div>
              ) : (
                <ul className="collab-list">
                  {connections.map((u) => {
                    const onMap = alreadyOnMap.has(u.id);
                    return (
                      <li key={u.id} className="collab-item">
                        <Avatar user={u} size={36} />

                        <div className="collab-ident">
                          <span className="collab-name">{getDisplayName(u)}</span>
                        </div>

                        {onMap ? (
                          <div className="collab-actions">
                            <button
                              className="mmt-btn collab-action-btn collab-action-btn--remove"
                              disabled={busy}
                              onClick={() => handleRemove({ userId: u.id, name: u.name, email: u.email })}
                            >
                              Remove
                            </button>
                          </div>
                        ) : (
                          <div className="collab-actions">
                            <button className="mmt-btn collab-action-btn collab-action-btn--viewer" disabled={busy} onClick={() => handleAdd(u, 'viewer')}>
                              Add Viewer
                            </button>
                            <button className="mmt-btn collab-action-btn collab-action-btn--commenter" disabled={busy} onClick={() => handleAdd(u, 'commenter')}>
                              Add Commenter
                            </button>
                            <button className="mmt-btn collab-action-btn collab-action-btn--editor" disabled={busy} onClick={() => handleAdd(u, 'editor')}>
                              Add Editor
                            </button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}

          {currentCollaborators.length > 0 && (
            <>
              <div className="collab-heading" style={{ marginTop: 12 }}>
                Current collaborators
              </div>
              <ul className="collab-list">
                {currentCollaborators.map((c) => (
                  <li key={c.userId} className="collab-item collab-item--compact">
                    <Avatar user={c} size={32} />
                    <div className="collab-ident">
                      <span className="collab-name">{getDisplayName(c)}</span>
                    </div>
                    <span className="collab-role">{String(c.role).toLowerCase?.() || c.role}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
    </div>
  );

  if (hideToggle) {
    return renderCard();
  }

  return (
    <div className="collab-panel">
      <button className="collab-toggle" onClick={() => setOpen((v) => !v)}>
        {open ? 'Close' : 'Collaborators'}
      </button>

      {open && renderCard()}
    </div>
  );
}
