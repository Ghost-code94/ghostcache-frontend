import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  deleteAgentResponseById,
  getAgentResponseById,
  getAgentResponses,
} from '../../features/askAi/responseStore';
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
  const [items, setItems] = useState(() => getAgentResponses());

  const selected = useMemo(() => {
    if (runId) return getAgentResponseById(runId);
    return items[0] || null;
  }, [runId, items]);

  useEffect(() => {
    if (!runId && items.length > 0) {
      navigate(`/agent-responses/${encodeURIComponent(items[0].runId)}`, { replace: true });
    }
  }, [runId, items, navigate]);

  const handleDelete = (id) => {
    const ok = deleteAgentResponseById(id);
    if (!ok) return;
    const next = getAgentResponses();
    setItems(next);
    if (runId === id) {
      if (next[0]?.runId) {
        navigate(`/agent-responses/${encodeURIComponent(next[0].runId)}`, { replace: true });
      } else {
        navigate('/agent-responses', { replace: true });
      }
    }
  };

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
            <div
              key={item.runId}
              className={`gc-responses__item ${selected?.runId === item.runId ? 'active' : ''}`}
            >
              <button
                type="button"
                className="gc-responses__itemOpen"
                onClick={() => navigate(`/agent-responses/${encodeURIComponent(item.runId)}`)}
              >
                <div className="gc-responses__item-question">{item.question || 'Untitled query'}</div>
                <div className="gc-responses__item-meta">{formatAt(item.at)}</div>
              </button>
              <button
                type="button"
                className="gc-responses__delete"
                onClick={() => handleDelete(item.runId)}
                aria-label="Delete saved response"
              >
                Delete
              </button>
            </div>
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
              <div className="gc-responses__detailActions">
                <button
                  type="button"
                  className="gc-responses__delete gc-responses__deleteDetail"
                  onClick={() => handleDelete(selected.runId)}
                >
                  Delete This Response
                </button>
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
