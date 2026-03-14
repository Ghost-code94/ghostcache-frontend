import React, { useEffect, useMemo, useState } from 'react';
import { FaArrowUpRightFromSquare, FaBolt, FaCircleCheck, FaCodeBranch, FaRobot, FaTrash } from 'react-icons/fa6';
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

function formatRelative(ts) {
  const n = Number(ts || 0);
  if (!n) return '';
  const delta = Math.max(0, Date.now() - n);
  const sec = Math.floor(delta / 1000);
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  return `${day}d ago`;
}

function excerpt(text, max = 110) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return 'No preview available yet.';
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trimEnd()}…`;
}

function getItemKind(item) {
  return String(item?.source || '').toLowerCase() === 'aac' ? 'Agent Run' : 'Ask AI';
}

function getRunState(aacRun) {
  const status = String(aacRun?.status || '').toLowerCase();
  if (status === 'succeeded') return { label: 'Completed', tone: 'success' };
  if (status === 'failed' || status === 'cancelled') return { label: 'Needs Review', tone: 'danger' };
  return { label: status || 'Unknown', tone: 'neutral' };
}

function renderContent(text) {
  const raw = String(text || '').trim();
  if (!raw) {
    return <p className="gc-responses__emptyCopy">No content returned for this result.</p>;
  }

  const blocks = raw.split(/\n{2,}/).map((block) => block.trim()).filter(Boolean);
  return blocks.map((block, index) => {
    if (block.startsWith('```') && block.endsWith('```')) {
      const code = block.replace(/^```[\w-]*\n?/, '').replace(/\n?```$/, '');
      return (
        <pre key={`code-${index}`} className="gc-responses__codeBlock">
          <code>{code}</code>
        </pre>
      );
    }

    const lines = block.split('\n').map((line) => line.trim()).filter(Boolean);
    if (lines.length > 1 && lines.every((line) => /^[-*]\s+/.test(line))) {
      return (
        <ul key={`ul-${index}`} className="gc-responses__bulletList">
          {lines.map((line, lineIndex) => <li key={`ul-item-${lineIndex}`}>{line.replace(/^[-*]\s+/, '')}</li>)}
        </ul>
      );
    }

    if (lines.length > 1 && lines.every((line) => /^\d+\.\s+/.test(line))) {
      return (
        <ol key={`ol-${index}`} className="gc-responses__numberList">
          {lines.map((line, lineIndex) => <li key={`ol-item-${lineIndex}`}>{line.replace(/^\d+\.\s+/, '')}</li>)}
        </ol>
      );
    }

    if (lines.length === 1 && /^#{1,3}\s+/.test(lines[0])) {
      return (
        <h3 key={`heading-${index}`} className="gc-responses__contentHeading">
          {lines[0].replace(/^#{1,3}\s+/, '')}
        </h3>
      );
    }

    return (
      <p key={`p-${index}`} className="gc-responses__paragraph">
        {lines.join(' ')}
      </p>
    );
  });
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

  const activeRunId = String(aacRun?.id || runId);
  const selectedSavedItem = selected || null;
  const selectedTime = selectedSavedItem?.at || Date.parse(String(aacRun?.updatedAt || aacRun?.finishedAt || '')) || 0;
  const runState = getRunState(aacRun);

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
      <section className="gc-responses__hero">
        <div className="gc-responses__heroGlow" aria-hidden="true" />
        <div className="gc-responses__heroIcon" aria-hidden="true">
          <FaRobot />
        </div>
        <div className="gc-responses__heroCopy">
          <div className="gc-responses__eyebrow">AI Workspace</div>
          <h1>Agent Responses</h1>
          <p>Review saved Ask AI answers and AAC execution analysis in one place, without losing the thread.</p>
        </div>
        <div className="gc-responses__heroStats" aria-label="Response counts">
          <div className="gc-responses__statCard">
            <span className="gc-responses__statValue">{items.length}</span>
            <span className="gc-responses__statLabel">Saved replies</span>
          </div>
          <div className="gc-responses__statCard">
            <span className="gc-responses__statValue">{runId && !selected ? 1 : 0}</span>
            <span className="gc-responses__statLabel">Live agent runs</span>
          </div>
        </div>
      </section>

      <div className="gc-responses__layout">
        <aside className="gc-responses__listShell" aria-label="Response history">
          <div className="gc-responses__panelHead">
            <div>
              <div className="gc-responses__panelEyebrow">History</div>
              <h2>Recent outputs</h2>
            </div>
            <span className="gc-responses__panelCount">{listItems.length}</span>
          </div>
          <div className="gc-responses__list">
            {listItems.length === 0 && <p className="gc-responses__empty">No responses saved yet.</p>}
            {listItems.map((item) => (
              <div
                key={item.runId}
                className={`gc-responses__item ${
                  (selected?.runId === item.runId || activeRunId === String(item.runId)) ? 'active' : ''
                }`}
              >
                <button
                  type="button"
                  className="gc-responses__itemOpen"
                  onClick={() => navigate(`/agent-responses/${encodeURIComponent(item.runId)}`)}
                >
                  <div className="gc-responses__itemTop">
                    <span className={`gc-responses__itemChip ${getItemKind(item) === 'Agent Run' ? 'agent' : ''}`}>
                      {getItemKind(item)}
                    </span>
                    <span className="gc-responses__itemMeta">{formatRelative(item.at)}</span>
                  </div>
                  <div className="gc-responses__itemQuestion">{item.question || 'Untitled query'}</div>
                  <div className="gc-responses__itemPreview">
                    {String(item?.source || '').toLowerCase() === 'aac'
                      ? 'Execution summary, analysis, and GitHub artifacts'
                      : excerpt(item.response)}
                  </div>
                  <div className="gc-responses__itemMeta">{formatAt(item.at)}</div>
                </button>
                <button
                  type="button"
                  className="gc-responses__delete"
                  onClick={() => handleDelete(item.runId)}
                  aria-label="Delete saved response"
                  disabled={String(item?.source || '').toLowerCase() === 'aac'}
                >
                  <FaTrash />
                </button>
              </div>
            ))}
          </div>
        </aside>

        <main className="gc-responses__detail" aria-live="polite">
          {!selected && !aacRun && !aacLoading && !aacError && (
            <div className="gc-responses__detailEmpty">
              <div className="gc-responses__detailEmptyIcon" aria-hidden="true">
                <FaBolt />
              </div>
              <h2>Select a response</h2>
              <p>Choose any saved Ask AI reply or agent run from the left to inspect the full result.</p>
            </div>
          )}
          {selected && (
            <>
              <section className="gc-responses__detailHero">
                <div>
                  <div className="gc-responses__detailMetaRow">
                    <span className="gc-responses__detailChip">Ask AI</span>
                    <span className="gc-responses__meta">{formatAt(selected.at)}</span>
                  </div>
                  <h2>{selected.question || 'Untitled query'}</h2>
                  <p className="gc-responses__detailLead">
                    Saved answer ready for review. Use this surface to scan the response, copy details, or remove it.
                  </p>
                </div>
                <div className="gc-responses__detailBadges">
                  <div className="gc-responses__signalCard">
                    <span className="gc-responses__signalLabel">Status</span>
                    <span className="gc-responses__signalValue is-success">
                      <FaCircleCheck /> Saved
                    </span>
                  </div>
                  <div className="gc-responses__signalCard">
                    <span className="gc-responses__signalLabel">Age</span>
                    <span className="gc-responses__signalValue">{formatRelative(selected.at)}</span>
                  </div>
                </div>
              </section>

              <section className="gc-responses__sectionCard">
                <div className="gc-responses__sectionHead">
                  <div className="gc-responses__sectionEyebrow">Prompt</div>
                  <h3>Question</h3>
                </div>
                <div className="gc-responses__callout">
                  <p className="gc-responses__question">{selected.question || '(none)'}</p>
                </div>
              </section>

              <section className="gc-responses__sectionCard">
                <div className="gc-responses__sectionHead">
                  <div className="gc-responses__sectionEyebrow">Output</div>
                  <h3>Response</h3>
                </div>
                <div className="gc-responses__answerSurface">
                  {renderContent(selected.response)}
                </div>
              </section>

              <div className="gc-responses__detailActions">
                <button
                  type="button"
                  className="gc-responses__delete gc-responses__deleteDetail"
                  onClick={() => handleDelete(selected.runId)}
                >
                  <FaTrash />
                  Delete This Response
                </button>
              </div>
            </>
          )}
          {!selected && aacLoading && <div className="gc-responses__loadingCard">Loading agent result...</div>}
          {!selected && !aacLoading && aacError && <div className="gc-responses__errorCard">{aacError}</div>}
          {!selected && !aacLoading && !aacError && aacRun && (
            <>
              <section className="gc-responses__detailHero">
                <div>
                  <div className="gc-responses__detailMetaRow">
                    <span className={`gc-responses__detailChip is-${runState.tone}`}>{runState.label}</span>
                    <span className="gc-responses__detailChip is-outline">AAC Run #{aacRun.id}</span>
                    <span className="gc-responses__meta">{formatAt(selectedTime)}</span>
                  </div>
                  <h2>{aacRun.objective || `AAC run #${aacRun.id}`}</h2>
                  <p className="gc-responses__detailLead">
                    Execution result from the agent worker, including the reasoning summary and any GitHub output it produced.
                  </p>
                </div>
                <div className="gc-responses__detailBadges">
                  <div className="gc-responses__signalCard">
                    <span className="gc-responses__signalLabel">Run Type</span>
                    <span className="gc-responses__signalValue">
                      <FaRobot /> Agent execution
                    </span>
                  </div>
                  <div className="gc-responses__signalCard">
                    <span className="gc-responses__signalLabel">Updated</span>
                    <span className="gc-responses__signalValue">{formatRelative(selectedTime)}</span>
                  </div>
                </div>
              </section>

              <section className="gc-responses__sectionCard">
                <div className="gc-responses__sectionHead">
                  <div className="gc-responses__sectionEyebrow">Objective</div>
                  <h3>Requested work</h3>
                </div>
                <div className="gc-responses__callout">
                  <p className="gc-responses__question">{aacRun.objective || '(none)'}</p>
                </div>
              </section>

              <section className="gc-responses__sectionCard">
                <div className="gc-responses__sectionHead">
                  <div className="gc-responses__sectionEyebrow">Analysis</div>
                  <h3>Agent result</h3>
                </div>
                <div className="gc-responses__answerSurface">
                  {renderContent(aacRun.assistantSummary || aacRun.errorText || '(No analysis returned)')}
                </div>
              </section>

              {(aacRun.commitSha || aacRun.prUrl) && (
                <section className="gc-responses__sectionCard">
                  <div className="gc-responses__sectionHead">
                    <div className="gc-responses__sectionEyebrow">GitHub</div>
                    <h3>Artifacts</h3>
                  </div>
                  <div className="gc-responses__githubGrid">
                    <div className="gc-responses__githubCard">
                      <div className="gc-responses__githubLabel">Commit</div>
                      <div className="gc-responses__githubValue">{aacRun.commitSha || '-'}</div>
                    </div>
                    <div className="gc-responses__githubCard">
                      <div className="gc-responses__githubLabel">Pull Request</div>
                      <div className="gc-responses__githubValue">
                        {aacRun.prUrl ? (
                          <a href={aacRun.prUrl} target="_blank" rel="noreferrer" className="gc-responses__linkButton">
                            Open PR <FaArrowUpRightFromSquare />
                          </a>
                        ) : (
                          '-'
                        )}
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {aacRun.commitSha && !aacRun.prUrl && (
                <section className="gc-responses__inlineInfo">
                  <FaCodeBranch />
                  <span>This run completed with a commit but no pull request link was returned.</span>
                </section>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
