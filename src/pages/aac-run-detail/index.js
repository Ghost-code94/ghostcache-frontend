import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { getAacRun } from '../../features/askAi/api/askAiApi';
import './AacRunDetail.css';

function fmt(ts) {
  const v = String(ts || '').trim();
  if (!v) return '';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v;
  return d.toLocaleString();
}

export default function AacRunDetailPage() {
  const navigate = useNavigate();
  const { runId = '' } = useParams();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [run, setRun] = useState(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const next = await getAacRun(runId);
        if (!cancelled) setRun(next || null);
      } catch (e) {
        if (!cancelled) setError(e?.message || 'Failed to load AAC run details.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    if (runId) load();
    return () => { cancelled = true; };
  }, [runId]);

  const status = useMemo(() => String(run?.status || '').toLowerCase(), [run?.status]);

  return (
    <div className="gc-aac-run-page">
      <div className="card gc-aac-run-head">
        <button type="button" className="gc-aac-run-back" onClick={() => navigate(-1)}>
          Back
        </button>
        <h1>AAC Run #{runId}</h1>
        {status && <p className={`gc-aac-run-status status-${status}`}>Status: {status}</p>}
      </div>

      {loading && <div className="card gc-aac-run-card">Loading run details…</div>}
      {!loading && error && <div className="card gc-aac-run-card gc-aac-run-error">{error}</div>}

      {!loading && !error && run && (
        <div className="card gc-aac-run-card">
          <p><strong>Objective:</strong> {run.objective || '-'}</p>
          <p><strong>Updated:</strong> {fmt(run.updatedAt)}</p>
          {run.finishedAt && <p><strong>Finished:</strong> {fmt(run.finishedAt)}</p>}

          <h2>Summary</h2>
          <pre className="gc-aac-run-pre">{run.assistantSummary || '(No summary returned)'}</pre>

          <h2>GitHub</h2>
          <p><strong>Commit:</strong> {run.commitSha || '-'}</p>
          <p>
            <strong>PR:</strong>{' '}
            {run.prUrl ? (
              <a href={run.prUrl} target="_blank" rel="noreferrer">
                {run.prUrl}
              </a>
            ) : (
              '-'
            )}
          </p>

          {run.errorText && (
            <>
              <h2>Error</h2>
              <pre className="gc-aac-run-pre gc-aac-run-error">{run.errorText}</pre>
            </>
          )}
        </div>
      )}
    </div>
  );
}
