import React, { useEffect, useMemo, useState } from 'react';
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
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!isLoading) return undefined;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isLoading]);

  const hasSteps = Array.isArray(steps) && steps.length > 0;
  const sorted = useMemo(
    () => (Array.isArray(steps) ? [...steps].sort((a, b) => (a?.at || 0) - (b?.at || 0)) : []),
    [steps]
  );
  const grouped = useMemo(() => {
    return sorted.reduce((acc, s) => {
      const prev = acc[acc.length - 1];
      if (prev && prev.event === s?.event) {
        prev.count += 1;
        prev.last = s;
        return acc;
      }
      acc.push({ event: s?.event, first: s, last: s, count: 1 });
      return acc;
    }, []);
  }, [sorted]);
  const latest = sorted[sorted.length - 1];
  const isDone = !isLoading && (latest?.event === 'thread.done' || latest?.event === 'assistant.done');
  const startedAt = Number(sorted[0]?.at || 0);
  const lastAt = Number(latest?.at || startedAt || Date.now());
  const elapsedSec = startedAt ? Math.max(0, Math.floor((now - startedAt) / 1000)) : 0;
  const idleSec = Math.max(0, Math.floor((now - lastAt) / 1000));

  if (!hasSteps) return null;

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
      <div className="agent-timeline__meta">
        <span>Elapsed {elapsedSec}s</span>
        {isLoading && <span>{idleSec >= 12 ? 'Still processing…' : `Last update ${idleSec}s ago`}</span>}
      </div>

      <div className="agent-timeline__rail" aria-hidden="true">
        <div className={`agent-timeline__progress ${isLoading ? 'live' : ''}`} />
      </div>

      <div className="agent-timeline__list">
        {grouped.map((g, idx) => (
          <details
            key={g.last?.id || `${g.event}-${g.last?.at}`}
            className={`agent-timeline__item event-${String(g?.event || '').replace(/\./g, '-')}`}
            open={isLoading ? idx >= grouped.length - 2 : idx === grouped.length - 1}
          >
            <summary className="agent-timeline__item-head">
              <span className="agent-timeline__icon">{eventIcon(g?.event)}</span>
              <span className="agent-timeline__event">{eventLabel(g?.event)}</span>
              {g.count > 1 && <span className="agent-timeline__count">x{g.count}</span>}
              <span className="agent-timeline__time">{formatTime(g.last?.at)}</span>
            </summary>
            {g.last?.detail && <div className="agent-timeline__detail">{g.last.detail}</div>}
            {payloadPreview(g.last?.payload) && <pre className="agent-timeline__payload">{payloadPreview(g.last?.payload)}</pre>}
          </details>
        ))}
      </div>
    </div>
  );
}
