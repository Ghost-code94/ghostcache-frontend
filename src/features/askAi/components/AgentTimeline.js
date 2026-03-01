import React from 'react';
import './AgentTimeline.css';

function eventIcon(eventName = '') {
  if (eventName === 'thread.started') return '◎';
  if (eventName === 'tool.call') return '⚙';
  if (eventName === 'tool.result') return '✓';
  if (eventName === 'assistant.done') return '✦';
  if (eventName === 'thread.done') return '◆';
  if (eventName === 'thread.error') return '!';
  return '•';
}

function eventLabel(eventName = '') {
  return eventName.replace(/\./g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());
}

function formatTime(ts) {
  if (!ts) return '';
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function payloadPreview(payload) {
  if (!payload || typeof payload !== 'object') return '';
  try {
    const sanitize = (value) => {
      if (Array.isArray(value)) return value.map(sanitize);
      if (!value || typeof value !== 'object') return value;

      return Object.entries(value).reduce((acc, [k, v]) => {
        const key = String(k).toLowerCase();
        if (key === 'threadid' || key === 'thread_id') return acc;
        acc[k] = sanitize(v);
        return acc;
      }, {});
    };

    const raw = JSON.stringify(sanitize(payload));
    if (!raw) return '';
    return raw.length > 280 ? `${raw.slice(0, 280)}…` : raw;
  } catch {
    return '';
  }
}

export default function AgentTimeline({ steps = [], isLoading = false }) {
  if (!Array.isArray(steps) || steps.length === 0) return null;

  const sorted = [...steps].sort((a, b) => (a?.at || 0) - (b?.at || 0));
  const latest = sorted[sorted.length - 1];
  const isDone = !isLoading && (latest?.event === 'thread.done' || latest?.event === 'assistant.done');

  return (
    <div className="card agent-timeline" aria-live="polite">
      <div className="agent-timeline__header">
        <h3 className="agent-timeline__title">Agent Timeline</h3>
        <div className={`agent-timeline__status ${isLoading ? 'live' : 'done'}`}>
          <span className="agent-timeline__dot" />
          {isLoading ? (
            <span>
              Thinking
              <span className="agent-timeline__thinking" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
            </span>
          ) : (
            <span>{isDone ? 'Completed' : 'Idle'}</span>
          )}
        </div>
      </div>

      <div className="agent-timeline__rail" aria-hidden="true">
        <div className={`agent-timeline__progress ${isLoading ? 'live' : ''}`} />
      </div>

      <div className="agent-timeline__list">
        {sorted.map((s, idx) => (
          <details
            key={s.id || `${s.event}-${s.at}`}
            className={`agent-timeline__item event-${String(s?.event || '').replace(/\./g, '-')}`}
            open={isLoading ? idx >= sorted.length - 2 : idx === sorted.length - 1}
          >
            <summary className="agent-timeline__item-head">
              <span className="agent-timeline__icon">{eventIcon(s?.event)}</span>
              <span className="agent-timeline__event">{eventLabel(s?.event)}</span>
              <span className="agent-timeline__time">{formatTime(s?.at)}</span>
            </summary>
            {s?.detail && <div className="agent-timeline__detail">{s.detail}</div>}
            {payloadPreview(s?.payload) && <pre className="agent-timeline__payload">{payloadPreview(s?.payload)}</pre>}
          </details>
        ))}
      </div>
    </div>
  );
}
