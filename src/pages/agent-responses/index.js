import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  deleteAgentResponseById,
  getAgentResponseById,
  getAgentResponses,
} from '../../features/askAi/responseStore';
import { getAacRun } from '../../features/askAi/api/askAiApi';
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
  const [aacRun, setAacRun] = useState(null);
  const [aacLoading, setAacLoading] = useState(false);
  const [aacError, setAacError] = useState('');

  const selected = useMemo(() => {
    if (runId) return getAgentResponseById(runId);
    return items[0] || null;
  }, [runId, items]);

  const listItems = useMemo(() => {
    if (!aacRun || selected) return items;
    return [
      {
        runId: String(aacRun.id || runId),
        question: aacRun.objective || `AAC run #${runId}`,
        at: Date.parse(String(aacRun.updatedAt || aacRun.finishedAt || '')) || Date.now(),
        source: 'aac',
      },
      ...items.filter((item) => String(item?.runId || '') !== String(runId)),
    ];
  }, [aacRun, items, runId, selected]);

  useEffect(() => {
    if (!runId && items.length > 0) {
      navigate(`/agent-responses/${encodeURIComponent(items[0].runId)}`, { replace: true });
    }
  }, [runId, items, navigate]);

  useEffect(() => {
    let cancelled = false;

    async function loadAacRun() {
      if (!runId || selected) {
        setAacRun(null);
        setAacError('');
        setAacLoading(false);
        return;
      }

      setAacLoading(true);
      setAacError('');
      try {
        const next = await getAacRun(runId);
        if (!cancelled) {
          setAacRun(next || null);
        }
      } catch (e) {
        if (!cancelled) {
          setAacRun(null);
          setAacError(e?.message || 'Failed to load AAC run.');
        }
      } finally {
        if (!cancelled) setAacLoading(false);
      }
    }

    loadAacRun();
    return () => {
      cancelled = true;
    };
  }, [runId, selected]);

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
          {listItems.length === 0 && <p className="gc-responses__empty">No responses saved yet.</p>}
          {listItems.map((item) => (
            <div
              key={item.runId}
              className={`gc-responses__item ${
                (selected?.runId === item.runId || String(aacRun?.id || runId) === String(item.runId)) ? 'active' : ''
              }`}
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
                disabled={String(item?.source || '').toLowerCase() === 'aac'}
              >
                Delete
              </button>
            </div>
          ))}
        </aside>

        <main className="card gc-responses__detail" aria-live="polite">
          {!selected && !aacRun && !aacLoading && !aacError && <p>Select a response to view details.</p>}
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
          {!selected && aacLoading && <p>Loading agent result...</p>}
          {!selected && !aacLoading && aacError && <p>{aacError}</p>}
          {!selected && !aacLoading && !aacError && aacRun && (
            <>
              <div className="gc-responses__meta">
                {formatAt(Date.parse(String(aacRun.updatedAt || aacRun.finishedAt || '')) || Date.now())}
              </div>
              <h2>Objective</h2>
              <p className="gc-responses__question">{aacRun.objective || '(none)'}</p>
              <h2>Analysis</h2>
              <pre className="gc-responses__answer">
                {aacRun.assistantSummary || aacRun.errorText || '(No analysis returned)'}
              </pre>
              {(aacRun.commitSha || aacRun.prUrl) && (
                <>
                  <h2>GitHub</h2>
                  <p className="gc-responses__question">Commit: {aacRun.commitSha || '-'}</p>
                  <p className="gc-responses__question">
                    PR:{' '}
                    {aacRun.prUrl ? (
                      <a href={aacRun.prUrl} target="_blank" rel="noreferrer">
                        {aacRun.prUrl}
                      </a>
                    ) : (
                      '-'
                    )}
                  </p>
                </>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
