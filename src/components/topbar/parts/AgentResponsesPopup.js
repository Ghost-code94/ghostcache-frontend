import React from 'react';
import { FaRobot } from 'react-icons/fa';

function formatAgo(ts) {
  const delta = Math.max(0, Date.now() - Number(ts || 0));
  const sec = Math.floor(delta / 1000);
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  return `${day}d ago`;
}

function phaseLabel(job) {
  const ev = String(job?.lastEvent || '').toLowerCase();
  if (String(job?.source || '').toLowerCase() === 'aac' && job?.status === 'completed') return 'Analysis Ready';
  if (String(job?.source || '').toLowerCase() === 'aac' && job?.status === 'failed') return 'Needs Review';
  if (ev === 'thread.started') return 'Planning';
  if (ev === 'tool.call' || ev === 'tool.result') return 'Tool Run';
  if (ev === 'assistant.done') return 'Synthesizing';
  if (ev === 'thread.done') return 'Completed';
  if (ev === 'thread.error') return 'Failed';
  return job?.status === 'running' ? 'Working' : 'Idle';
}

export default function AgentResponsesPopup({
  innerRef,
  jobs = [],
  activeCount = 0,
  pendingCount = 0,
  onClose,
  onOpenPage,
  onOpenAskAi = () => {},
  onOpenJob = () => {},
  onDismissJob = () => {},
  onClearCompleted = () => {},
  onMarkAllViewed = () => {},
}) {
  const activeJobs = jobs.filter((j) => j?.status === 'running');
  const doneJobs = jobs.filter((j) => j?.status === 'completed' || j?.status === 'failed');

  return (
    <div className="gc-topbar__popup" ref={innerRef}>
      <div className="gc-topbar__overlay" onClick={onClose} aria-hidden="true" />
      <div
        className="gc-topbar__popupCard gc-topbar__agentPopup"
        role="dialog"
        aria-modal="true"
        aria-labelledby="agent-responses-title"
      >
        <button className="gc-topbar__close" onClick={onClose} aria-label="Close AI responses popup" type="button">
          &times;
        </button>

        <div className="gc-topbar__agentHero">
          <div className="gc-topbar__agentIconWrap" aria-hidden="true">
            <FaRobot className="gc-topbar__agentIcon" />
          </div>
          <div>
            <h2 id="agent-responses-title" className="gc-topbar__popupTitle">Agent Job Center</h2>
            <p className="gc-topbar__agentSub">
              Track long-running tasks even while you navigate around the app.
            </p>
          </div>
        </div>

        <div className="gc-topbar__agentBody">
          <div className="gc-topbar__agentRow">
            <span className="gc-topbar__agentChip">Active {activeCount}</span>
            <span>Completed alerts {pendingCount}</span>
          </div>

          <div className="gc-topbar__jobSection">
            <h3>Running</h3>
            {activeJobs.length === 0 && <p className="gc-topbar__agentEmpty">No active jobs.</p>}
            {activeJobs.map((job) => (
              <div key={job.runId} className="gc-topbar__jobCard running">
                <div className="gc-topbar__jobTop">
                  <span className="gc-topbar__jobPhase">{phaseLabel(job)}</span>
                  <span className="gc-topbar__timestamp">{formatAgo(job.updatedAt || job.startedAt)}</span>
                </div>
                <p className="gc-topbar__jobQuestion">{job.question || 'Untitled query'}</p>
                <div className="gc-topbar__jobMeta">
                  <span>{job.stepsCount || 0} events</span>
                  <span>{job.lastDetail || 'Still working...'}</span>
                </div>
                <div className="gc-topbar__jobActions">
                  <button type="button" className="gc-topbar__markAll" onClick={onOpenAskAi}>
                    Open Ask AI
                  </button>
                  <button type="button" className="gc-topbar__markRead" onClick={() => onDismissJob(job.runId)}>
                    Dismiss
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="gc-topbar__jobSection">
            <h3>Completed</h3>
            {doneJobs.length === 0 && <p className="gc-topbar__agentEmpty">No completed jobs yet.</p>}
            {doneJobs.slice(0, 8).map((job) => (
              <div key={job.runId} className={`gc-topbar__jobCard ${job.status === 'failed' ? 'failed' : 'done'}`}>
                <div className="gc-topbar__jobTop">
                  <span className="gc-topbar__jobPhase">{job.status === 'failed' ? 'Failed' : 'Completed'}</span>
                  <span className="gc-topbar__timestamp">{formatAgo(job.completedAt || job.updatedAt)}</span>
                </div>
                <p className="gc-topbar__jobQuestion">{job.question || 'Untitled query'}</p>
                {job.status === 'failed' ? (
                  <p className="gc-topbar__jobError">{job.error || 'Run failed'}</p>
                ) : (
                  <p className="gc-topbar__jobMeta">
                    {String(job?.source || '').toLowerCase() === 'aac'
                      ? 'Analysis ready'
                      : job.response ? 'Response saved' : 'Completed'}
                  </p>
                )}
                <div className="gc-topbar__jobActions">
                  {job.status === 'completed' && (
                    <button type="button" className="gc-topbar__markAll" onClick={() => onOpenJob(job.runId, true)}>
                      {String(job?.source || '').toLowerCase() === 'aac' ? 'Open Analysis' : 'Open Response'}
                    </button>
                  )}
                  {job.status === 'failed' && (
                    <button type="button" className="gc-topbar__markAll" onClick={() => onOpenJob(job.runId, true)}>
                      {String(job?.source || '').toLowerCase() === 'aac' ? 'Open Result' : 'Re-open Ask AI'}
                    </button>
                  )}
                  <button type="button" className="gc-topbar__markRead" onClick={() => onDismissJob(job.runId)}>
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="gc-topbar__agentActions">
          <button type="button" className="gc-topbar__markRead" onClick={onMarkAllViewed}>
            Mark Completed Seen
          </button>
          <button type="button" className="gc-topbar__markRead" onClick={onClearCompleted}>
            Clear Completed
          </button>
          <button type="button" className="gc-topbar__markAll" onClick={onOpenPage}>
            Open AI Responses
          </button>
        </div>
      </div>
    </div>
  );
}
