// src/components/mindmap/MyMapsPicker.jsx
import React from 'react';
import './MyMapsPicker.css';

export default function MyMapsPicker({
  maps,
  onSelect,
  onCreate,
  onClose,
  onRenameMap,
  onDeleteMap
}) {
  const canDelete = (m) => (m.role === 'OWNER' || m.role === 'owner');

  return (
    <div className="mmp-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label="My Maps">
      <div className="mmp-modal" onClick={(e) => e.stopPropagation()}>
        <div className="mmp-header">
          <div>
            <h3 className="mmp-title">My Maps</h3>
            <div className="mmp-subtitle">Pick a map to open or manage.</div>
          </div>

          <div className="mmp-headerActions">
            <button className="mmp-btn mmp-btn--primary" onClick={onCreate} type="button">
              + New Map
            </button>
            <button className="mmp-btn" onClick={onClose} type="button" aria-label="Close">
              ✕
            </button>
          </div>
        </div>

        {maps.length === 0 ? (
          <div className="mmp-empty">
            You don’t have any maps yet. Create a new one!
          </div>
        ) : (
          <ul className="mmp-list">
            {maps.map((m) => (
              <li key={m.id} className="mmp-item">
                <button className="mmp-itemMain" onClick={() => onSelect(m)} type="button">
                  <div className="mmp-itemTitle">{m.title}</div>
                  <div className="mmp-itemMeta">
                    Role: {(m.role?.toLowerCase?.() || String(m.role))} · Updated:{' '}
                    {new Date(m.updatedAt).toLocaleString()}
                  </div>
                </button>

                <div className="mmp-itemActions">
                  <button className="mmp-btn" onClick={() => onRenameMap(m)} type="button">Rename</button>
                  <button
                    className="mmp-btn mmp-btn--danger"
                    onClick={() => onDeleteMap(m)}
                    disabled={!canDelete(m)}
                    type="button"
                    title={!canDelete(m) ? 'Only the owner can delete this map' : 'Delete map'}
                  >
                    Delete
                  </button>
                  <button className="mmp-btn mmp-btn--ghost" onClick={() => onSelect(m)} type="button">
                    Open
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}