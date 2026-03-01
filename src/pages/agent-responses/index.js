import React, { useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { getAgentResponseById, getAgentResponses } from '../../features/askAi/responseStore';
import './AgentResponses.css';

function formatAt(ts) {
  const n = Number(ts || 0);
  if (!n) return '';
  try {
    return new Date(n).toLocaleString();
  } catch {
    return '';
  }
}

export default function AgentResponsesPage() {
  const navigate = useNavigate();
  const { runId = '' } = useParams();

  const items = useMemo(() => getAgentResponses(), []);
  const selected = useMemo(() => {
    if (runId) return getAgentResponseById(runId);
    return items[0] || null;
  }, [runId, items]);

  return (
    <div className="gc-responses">
      <div className="card gc-responses__header">
        <h1>AI Responses</h1>
        <p>Recent completed query results are saved here.</p>
      </div>

      <div className="gc-responses__layout">
        <aside className="card gc-responses__list" aria-label="Response history">
          {items.length === 0 && <p className="gc-responses__empty">No responses saved yet.</p>}
          {items.map((item) => (
            <button
              key={item.runId}
              type="button"
              className={`gc-responses__item ${selected?.runId === item.runId ? 'active' : ''}`}
              onClick={() => navigate(`/agent-responses/${encodeURIComponent(item.runId)}`)}
            >
              <div className="gc-responses__item-question">{item.question || 'Untitled query'}</div>
              <div className="gc-responses__item-meta">{formatAt(item.at)}</div>
            </button>
          ))}
        </aside>

        <main className="card gc-responses__detail" aria-live="polite">
          {!selected && <p>Select a response to view details.</p>}
          {selected && (
            <>
              <div className="gc-responses__meta">{formatAt(selected.at)}</div>
              <h2>Question</h2>
              <p className="gc-responses__question">{selected.question || '(none)'}</p>
              <h2>Response</h2>
              <pre className="gc-responses__answer">{selected.response}</pre>
            </>
          )}
        </main>
      </div>
    </div>
  );
}

