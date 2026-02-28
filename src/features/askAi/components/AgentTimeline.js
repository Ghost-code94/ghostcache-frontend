import React from 'react';

export default function AgentTimeline({ steps = [] }) {
  if (!Array.isArray(steps) || steps.length === 0) return null;

  return (
    <div className="card" style={{ marginTop: 12 }} aria-live="polite">
      <h3 style={{ marginTop: 0 }}>Agent Timeline</h3>
      <div style={{ display: 'grid', gap: 8 }}>
        {steps.map((s) => (
          <div key={s.id || `${s.event}-${s.at}`} className="answer" style={{ padding: 10 }}>
            <div style={{ fontWeight: 600 }}>{s.event}</div>
            {s.detail && <div style={{ opacity: 0.9 }}>{s.detail}</div>}
          </div>
        ))}
      </div>
    </div>
  );
}
