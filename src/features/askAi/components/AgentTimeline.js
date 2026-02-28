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
        {sorted.map((s) => (
          <details key={s.id || `${s.event}-${s.at}`} className="agent-timeline__item" open>
            <summary className="agent-timeline__item-head">
              <span className="agent-timeline__icon">{eventIcon(s?.event)}</span>
              <span className="agent-timeline__event">{eventLabel(s?.event)}</span>
              <span className="agent-timeline__time">{formatTime(s?.at)}</span>
            </summary>
            {s?.detail && <div className="agent-timeline__detail">{s.detail}</div>}
          </details>
        ))}
      </div>
    </div>
  );
}
