import React from 'react';

export default function MyMapsPicker({
  maps,
  onSelect,
  onCreate,
  onClose,
  onRenameMap,   // new
  onDeleteMap    // new
}) {
  const canDelete = (m) => (m.role === 'OWNER' || m.role === 'owner'); // backend sends MapRole

  return (
    <div
      style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: '#fff', borderRadius: 12, padding: 16, width: 560, maxHeight: '70vh', overflow: 'auto'
        }}
        onClick={e => e.stopPropagation()}
      >
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:12 }}>
          <h3 style={{ margin: 0 }}>My Maps</h3>
          <button onClick={onCreate}>+ New Map</button>
        </div>

        {maps.length === 0 ? (
          <div style={{ opacity: 0.75, padding: '16px 0' }}>
            You don’t have any maps yet. Create a new one!
          </div>
        ) : (
          <ul style={{ listStyle:'none', padding:0, margin:0 }}>
            {maps.map(m => (
              <li key={m.id}
                  style={{
                    border:'1px solid #eee', borderRadius:8, padding:10, marginBottom:8
                  }}
              >
                <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', gap:12 }}>
                  <div style={{ flex: 1, cursor:'pointer' }} onClick={() => onSelect(m)}>
                    <div style={{ fontWeight:600 }}>{m.title}</div>
                    <div style={{ fontSize:12, opacity:0.7 }}>
                      Role: {(m.role?.toLowerCase?.() || String(m.role))} · Updated: {new Date(m.updatedAt).toLocaleString()}
                    </div>
                  </div>
                  <div style={{ display:'flex', gap:8 }}>
                    <button onClick={() => onRenameMap(m)}>Rename</button>
                    <button
                      onClick={() => onDeleteMap(m)}
                      disabled={!canDelete(m)}
                      title={!canDelete(m) ? 'Only the owner can delete this map' : 'Delete map'}
                    >
                      Delete
                    </button>
                    <button onClick={() => onSelect(m)}>Open</button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
