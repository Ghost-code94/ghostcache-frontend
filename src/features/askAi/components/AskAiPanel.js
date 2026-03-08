// src/features/askAi/components/AskAiPanel.jsx
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useOpenAiQuery } from '../../../pages/openai-query/useOpenAiQuery';
import { useAgentThread } from '../hooks/useAgentThread';
import AgentTimeline from './AgentTimeline';
import CollapsibleSection from '../../../pages/openai-query/components/CollapsibleSection';
import { useGithubIntegration } from '../../../pages/openai-query/useGithubIntegration';
import { apiFetch } from '../../../utils/api';
import { notify } from '../../../ui/toast';
import {
  approveAacRun,
  cancelAacRun,
  createAacRun,
  getAacRun,
  listAacRunEvents,
  streamAacRunEvents,
} from '../api/askAiApi';

const AAC_TERMINAL_STATUSES = new Set(['succeeded', 'failed', 'cancelled']);

function isTerminalAacStatus(status) {
  return AAC_TERMINAL_STATUSES.has(String(status || '').toLowerCase());
}

function formatAacTimestamp(value) {
  if (!value) return 'n/a';
  const ts = Date.parse(String(value));
  if (Number.isNaN(ts)) return String(value);
  return new Date(ts).toLocaleString();
}

export default function AskAiPanel({ isDrawingMode, selectedMapName }) {
  const agentEnabled =
    String(import.meta.env.REACT_APP_AGENT_V1 || '').toLowerCase() === 'true';

  const gh = useGithubIntegration();

  const legacy = useOpenAiQuery({
    selectedMapName,
    isDrawingMode,
    githubRepo: gh.repo,
    githubBranch: gh.branch,
    githubConnected: gh.connected,
  });
  const agent = useAgentThread({
    selectedMapName,
    isDrawingMode,
    githubRepo: gh.repo,
    githubBranch: gh.branch,
    githubConnected: gh.connected,
  });

  // Draw/map mutation currently relies on legacy /chat + /draw pipeline.
  // Keep agent mode for non-drawing queries.
  const active = agentEnabled && !isDrawingMode ? agent : legacy;

  const {
    question,
    answer,
    apiKey,
    isLoading,
    isSavingApiKey,
    error,
    isApiSettingsOpen,
    steps = [],
    setQuestion,
    setApiKey,
    toggleApiSettings,
    handleClear,
    handleCopy,
    handleQuery,
    submitQuestion,
    handleSaveApiKey,
  } = active;

  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [micPermission, setMicPermission] = useState('unknown');
  const mediaRecorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const [aacObjective, setAacObjective] = useState('');
  const [aacTargetEnv, setAacTargetEnv] = useState('dev');
  const [aacSubmitting, setAacSubmitting] = useState(false);
  const [aacApplyingToMap, setAacApplyingToMap] = useState(false);
  const [aacActionBusy, setAacActionBusy] = useState(false);
  const [aacError, setAacError] = useState('');
  const [aacRun, setAacRun] = useState(null);
  const [aacEvents, setAacEvents] = useState([]);
  const aacStreamRef = useRef(null);
  const aacLatestEventIdRef = useRef(0);
  const aacPollingBusyRef = useRef(false);

  const mergeAacEvents = (incoming) => {
    const add = Array.isArray(incoming) ? incoming : [];
    setAacEvents((prev) => {
      if (!add.length) return prev;
      const byId = new Map();
      for (const evt of prev) {
        const id = Number(evt?.id || 0);
        if (id) byId.set(id, evt);
      }
      for (const evt of add) {
        const id = Number(evt?.id || 0);
        if (!id || byId.has(id)) continue;
        byId.set(id, evt);
      }
      const merged = Array.from(byId.values()).sort(
        (a, b) => Number(a?.id || 0) - Number(b?.id || 0)
      );
      const last = merged.length ? Number(merged[merged.length - 1]?.id || 0) : 0;
      aacLatestEventIdRef.current = last > 0 ? last : aacLatestEventIdRef.current;
      return merged;
    });
  };

  const canRecord =
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    !!navigator.mediaDevices?.getUserMedia &&
    typeof window.MediaRecorder !== 'undefined';

  useEffect(() => {
    let permStatus;
    (async () => {
      try {
        if (!navigator?.permissions?.query) return;
        permStatus = await navigator.permissions.query({ name: 'microphone' });
        setMicPermission(permStatus.state || 'unknown');
        permStatus.onchange = () => setMicPermission(permStatus.state || 'unknown');
      } catch (_) {
      }
    })();

    return () => {
      if (permStatus) permStatus.onchange = null;
      try {
        mediaRecorderRef.current?.stop?.();
      } catch (_) {
      }
      streamRef.current?.getTracks?.().forEach((track) => track.stop());
      streamRef.current = null;
      try {
        aacStreamRef.current?.close?.();
      } catch (_) {
      }
      aacStreamRef.current = null;
    };
  }, []);

  const attachAacStream = (runId) => {
    try {
      aacStreamRef.current?.close?.();
    } catch (_) {
    }
    aacStreamRef.current = streamAacRunEvents(
      runId,
      (evt) => {
        if (!evt || typeof evt !== 'object') return;
        mergeAacEvents([evt]);
      },
      () => {
      }
    );
  };

  const reloadAacRun = async (runId) => {
    const fresh = await getAacRun(runId);
    setAacRun(fresh || null);
  };

  const handleCreateAacRun = async () => {
    const objective = String(aacObjective || '').trim();
    if (!selectedMapName) {
      setAacError('Select a map before starting AAC.');
      return;
    }
    if (!objective) {
      setAacError('Objective is required.');
      return;
    }
    setAacError('');
    setAacSubmitting(true);
    try {
      const created = await createAacRun({
        mapName: selectedMapName,
        objective,
        targetEnv: aacTargetEnv || null,
        idempotencyKey: `web-${Date.now()}`,
      });
      const runId = Number(created?.runId || 0);
      setAacRun(created || null);
      const initialEvents = await listAacRunEvents(runId);
      setAacEvents([]);
      aacLatestEventIdRef.current = 0;
      mergeAacEvents(initialEvents);
      attachAacStream(runId);
      notify.success('aac-run-created', `AAC run #${runId} created`);
    } catch (err) {
      const msg = err?.message || 'Failed to create AAC run.';
      setAacError(msg);
      notify.error('aac-run-create-failed', msg);
    } finally {
      setAacSubmitting(false);
    }
  };

  const handleApplyAacObjectiveToMap = async () => {
    const objective = String(aacObjective || '').trim();
    if (!objective) {
      setAacError('Objective is required.');
      return;
    }
    if (!selectedMapName) {
      setAacError('Select a map before applying objective.');
      return;
    }
    if (!isDrawingMode) {
      setAacError('Enable Drawing Mode to apply objective to the map.');
      return;
    }

    setAacError('');
    setAacApplyingToMap(true);
    try {
      await submitQuestion?.(objective);
      notify.success('aac-objective-applied', 'Objective sent to map update pipeline.');
    } catch (err) {
      const msg = err?.message || 'Failed to apply objective to map.';
      setAacError(msg);
      notify.error('aac-objective-apply-failed', msg);
    } finally {
      setAacApplyingToMap(false);
    }
  };

  useEffect(() => {
    const runId = Number(aacRun?.runId || 0);
    if (!runId) return undefined;
    if (isTerminalAacStatus(aacRun?.status)) return undefined;

    let stopped = false;
    const tick = async () => {
      if (stopped || aacPollingBusyRef.current) return;
      aacPollingBusyRef.current = true;
      try {
        const [freshRun, freshEvents] = await Promise.all([
          getAacRun(runId),
          listAacRunEvents(runId, aacLatestEventIdRef.current || undefined),
        ]);
        if (stopped) return;
        setAacRun(freshRun || null);
        mergeAacEvents(freshEvents);
      } catch (_) {
      } finally {
        aacPollingBusyRef.current = false;
      }
    };

    const interval = setInterval(tick, 3000);
    tick();
    return () => {
      stopped = true;
      clearInterval(interval);
    };
  }, [aacRun?.runId, aacRun?.status]);

  const handleApproveAacRun = async () => {
    const runId = Number(aacRun?.runId || 0);
    if (!runId) return;
    setAacActionBusy(true);
    setAacError('');
    try {
      await approveAacRun(runId);
      await reloadAacRun(runId);
      notify.success('aac-run-approved', `AAC run #${runId} approved`);
    } catch (err) {
      const msg = err?.message || 'Failed to approve AAC run.';
      setAacError(msg);
      notify.error('aac-run-approve-failed', msg);
    } finally {
      setAacActionBusy(false);
    }
  };

  const handleCancelAacRun = async () => {
    const runId = Number(aacRun?.runId || 0);
    if (!runId) return;
    setAacActionBusy(true);
    setAacError('');
    try {
      await cancelAacRun(runId);
      await reloadAacRun(runId);
      notify.success('aac-run-cancelled', `AAC run #${runId} cancelled`);
    } catch (err) {
      const msg = err?.message || 'Failed to cancel AAC run.';
      setAacError(msg);
      notify.error('aac-run-cancel-failed', msg);
    } finally {
      setAacActionBusy(false);
    }
  };

  const handleStopRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === 'inactive') return;
    recorder.stop();
    setIsRecording(false);
  };

  const handleStartRecording = async () => {
    if (!canRecord || isLoading || isTranscribing) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      setMicPermission('granted');
      streamRef.current = stream;
      chunksRef.current = [];

      const mimeCandidates = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
      ];
      const supportedMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported?.(m));
      const recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event?.data?.size > 0) chunksRef.current.push(event.data);
      };

      recorder.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        chunksRef.current = [];

        if (!blob.size) {
          notify.warn('askai-voice-empty', 'No audio captured. Please try again.');
          return;
        }

        setIsTranscribing(true);
        try {
          const ext = blob.type.includes('mp4') ? 'm4a' : 'webm';
          const form = new FormData();
          form.append('audio', blob, `ask-ai-voice.${ext}`);
          const res = await apiFetch('chat/transcribe', {
            method: 'POST',
            body: form,
            csrfRetry: false,
          });
          const transcript = String(res?.text || '').trim();
          if (!transcript) {
            notify.warn('askai-voice-no-text', 'Could not transcribe audio. Please try again.');
            return;
          }

          setQuestion(transcript);
          await submitQuestion?.(transcript);
          notify.success('askai-voice-ok', 'Voice prompt sent.');
        } catch (err) {
          notify.error(
            'askai-voice-failed',
            err?.message || 'Voice transcription failed. Please try again.'
          );
        } finally {
          setIsTranscribing(false);
        }
      };

      recorder.start();
      setIsRecording(true);
    } catch (err) {
      const denied =
        err?.name === 'NotAllowedError' ||
        err?.name === 'SecurityError' ||
        /denied|permission/i.test(String(err?.message || ''));
      if (denied) setMicPermission('denied');
      notify.error(
        'askai-mic-permission',
        denied
          ? 'Microphone permission denied. On Android Chrome: open Chrome Settings > Site settings > Microphone and allow ghostcache.app, then retry.'
          : (err?.message || 'Microphone access failed. Please try again.')
      );
    }
  };

  const sortedSteps = useMemo(
    () => (Array.isArray(steps) ? [...steps].sort((a, b) => (a?.at || 0) - (b?.at || 0)) : []),
    [steps]
  );
  const latestEvent = sortedSteps.length ? sortedSteps[sortedSteps.length - 1]?.event || '' : '';
  const hasToolCall = sortedSteps.some((s) => s?.event === 'tool.call');
  const hasToolResult = sortedSteps.some((s) => s?.event === 'tool.result');
  const hasAssistantDone = sortedSteps.some((s) => s?.event === 'assistant.done');
  const stepCount = sortedSteps.length;

  const phaseLabel = useMemo(() => {
    if (!isLoading) return latestEvent ? 'Run complete' : 'Ready';
    if (latestEvent === 'thread.started') return 'Initializing run';
    if (latestEvent === 'tool.call' || latestEvent === 'tool.result') return 'Executing tools';
    if (latestEvent === 'assistant.done') return 'Finalizing answer';
    return 'Thinking';
  }, [isLoading, latestEvent]);

  const aacTimelineSteps = useMemo(
    () =>
      (Array.isArray(aacEvents) ? aacEvents : []).map((evt) => ({
        id: `aac-${evt?.id || Math.random().toString(16).slice(2)}`,
        event: evt?.eventType || 'event',
        detail: evt?.detail || '',
        at: evt?.createdAt ? new Date(evt.createdAt).getTime() : Date.now(),
        payload: evt,
      })),
    [aacEvents]
  );

  const aacDetailRows = useMemo(() => {
    if (!aacRun || typeof aacRun !== 'object') return [];
    return [
      ['Run ID', aacRun.runId],
      ['Status', aacRun.status],
      ['Map ID', aacRun.mapId],
      ['Node ID', aacRun.nodeId],
      ['Requested by', aacRun.requestedBy],
      ['Target env', aacRun.targetEnv || 'n/a'],
      ['Attempts', aacRun.attemptCount ?? 0],
      ['Next retry', formatAacTimestamp(aacRun.nextRetryAt)],
      ['Last error code', aacRun.lastErrorCode || 'n/a'],
      ['Requested at', formatAacTimestamp(aacRun.createdAt)],
      ['Updated at', formatAacTimestamp(aacRun.updatedAt)],
      ['Approved by', aacRun.approvedBy || 'n/a'],
      ['Approved at', formatAacTimestamp(aacRun.approvedAt)],
      ['Completed at', formatAacTimestamp(aacRun.completedAt)],
      ['Commit', aacRun.commitSha ? String(aacRun.commitSha).slice(0, 12) : 'n/a'],
      ['PR URL', aacRun.prUrl || 'n/a'],
      ['Objective', aacRun.objective || 'n/a'],
      ['Error', aacRun.errorText || 'n/a'],
    ];
  }, [aacRun]);

  return (
    <div className="ask-ai-section" role="tabpanel" aria-labelledby="tab-ask-ai">
      <div className="askai-title-row">
        <h2>Get crisp answers</h2>
        <span className={`askai-run-pill ${isLoading ? 'live' : 'idle'}`}>{phaseLabel}</span>
      </div>

      <div className="askai-stage-strip" aria-live="polite">
        <div className={`askai-stage ${stepCount > 0 ? 'done' : ''}`}>Queued</div>
        <div className={`askai-stage ${hasToolCall ? 'done' : isLoading ? 'live' : ''}`}>Plan</div>
        <div className={`askai-stage ${hasToolResult ? 'done' : isLoading && hasToolCall ? 'live' : ''}`}>Tool Run</div>
        <div className={`askai-stage ${hasAssistantDone ? 'done' : isLoading ? 'live' : ''}`}>Response</div>
        <div className="askai-stage-count">{stepCount} steps</div>
      </div>

      <div className="card" role="region" aria-label="AAC Runtime" style={{ marginBottom: 10 }}>
        <h3 style={{ marginTop: 0 }}>Architecture-as-Code Runtime</h3>
        <div className="gc-grid">
          <div className="gc-field">
            <label className="gc-label" htmlFor="aac-objective">Objective</label>
            <textarea
              id="aac-objective"
              className="gc-input"
              rows={3}
              value={aacObjective}
              onChange={(e) => setAacObjective(e.target.value)}
              placeholder="Describe the change the agent should implement"
            />
          </div>
          <div className="gc-field">
            <label className="gc-label" htmlFor="aac-target-env">Target env</label>
            <select
              id="aac-target-env"
              className="gc-input"
              value={aacTargetEnv}
              onChange={(e) => setAacTargetEnv(e.target.value)}
            >
              <option value="dev">dev</option>
              <option value="staging">staging</option>
              <option value="prod">prod</option>
            </select>
          </div>
        </div>
        <div className="button-group" style={{ marginTop: 8 }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={aacSubmitting}
            onClick={handleCreateAacRun}
          >
            {aacSubmitting ? 'Starting…' : 'Start AAC Run'}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={aacApplyingToMap || isLoading}
            onClick={handleApplyAacObjectiveToMap}
          >
            {aacApplyingToMap ? 'Applying…' : 'Apply Objective To Map'}
          </button>
          {aacRun?.status === 'needs_approval' && (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={aacActionBusy}
              onClick={handleApproveAacRun}
            >
              Approve
            </button>
          )}
          {aacRun && !['succeeded', 'failed', 'cancelled'].includes(String(aacRun?.status || '')) && (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={aacActionBusy}
              onClick={handleCancelAacRun}
            >
              Cancel
            </button>
          )}
        </div>
        {aacError && <div className="error-message" style={{ marginTop: 8 }}>{aacError}</div>}
        {aacRun && (
          <div style={{ marginTop: 8, fontSize: 13 }}>
            <strong>Run #{aacRun.runId}</strong> · status: <strong>{aacRun.status}</strong>
            {aacRun?.prUrl ? <span> · <a href={aacRun.prUrl} target="_blank" rel="noreferrer">PR</a></span> : null}
            {aacRun?.commitSha ? <span> · commit {String(aacRun.commitSha).slice(0, 10)}</span> : null}
            {aacRun?.errorText ? <div className="error-message">{aacRun.errorText}</div> : null}
          </div>
        )}
        {!!aacDetailRows.length && (
          <div className="askai-aac-details" style={{ marginTop: 10 }}>
            {aacDetailRows.map(([label, value]) => (
              <div key={label} className="askai-aac-details__row">
                <span className="askai-aac-details__label">{label}</span>
                <span className="askai-aac-details__value">{String(value ?? 'n/a')}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Optional: API key settings collapsible */}
      <div className="api-settings-toggle" style={{ marginBottom: 8 }}>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={toggleApiSettings}
          aria-expanded={isApiSettingsOpen}
        >
          {isApiSettingsOpen ? 'Hide API Settings' : 'Open API Settings'}
        </button>
      </div>

      {isApiSettingsOpen && (
        <div className="card" role="region" aria-label="API Settings">
          <div className="api-key-input">
            <label htmlFor="openai-api-key">OpenAI API key</label>
            <input
              id="openai-api-key"
              type="password"
              placeholder="sk-..."
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
            />
            <div className="button-group">
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleSaveApiKey}
                disabled={isSavingApiKey}
              >
                {isSavingApiKey ? 'Saving…' : 'Save API Key'}
              </button>
            </div>
          </div>
        </div>
      )}

      <CollapsibleSection
        title="GitHub Code Mode"
        subtitle={gh.connected ? `Connected as ${gh.login || 'GitHub user'}` : 'Connect GitHub to enable code edits'}
        defaultOpen={false}
        rightSlot={<span className={`gc-pill ${gh.connected ? 'on' : ''}`}>{gh.connected ? 'GitHub: ON' : 'GitHub: OFF'}</span>}
      >
        <div className="gc-grid">
          <div className="gc-field">
            <label className="gc-label" htmlFor="askai-github-repo">Repository</label>
            <select
              id="askai-github-repo"
              className="gc-input"
              value={gh.repo}
              onChange={(e) => gh.selectRepo(e.target.value)}
              disabled={!gh.connected || gh.isLoadingRepos}
            >
              <option value="">
                {!gh.connected
                  ? 'Connect GitHub first'
                  : gh.isLoadingRepos
                    ? 'Loading repositories...'
                    : 'Select a repository'}
              </option>
              {gh.repos.map((r) => (
                <option key={r.fullName} value={r.fullName}>
                  {r.fullName}{r.privateRepo ? ' (private)' : ''}
                </option>
              ))}
            </select>
            <div className="gc-help">
              Choose a repository from your connected GitHub account.
            </div>
          </div>
          <div className="gc-field">
            <label className="gc-label" htmlFor="askai-github-branch">Branch</label>
            <input
              id="askai-github-branch"
              className="gc-input"
              placeholder="main"
              value={gh.branch}
              onChange={(e) => gh.setBranch(e.target.value)}
            />
          </div>
        </div>
        <div className="button-group" style={{ marginTop: 10 }}>
          <button type="button" className="btn btn-primary" onClick={gh.connect} disabled={gh.isConnecting || gh.isLoadingStatus}>
            {gh.connected ? 'Reconnect GitHub' : 'Connect GitHub'}
          </button>
          <button type="button" className="btn btn-secondary" onClick={gh.saveRepoSettings} disabled={!gh.connected || gh.isSavingRepo}>
            {gh.isSavingRepo ? 'Saving…' : 'Save Repo Settings'}
          </button>
          <button type="button" className="btn btn-secondary" onClick={gh.disconnect} disabled={!gh.connected || gh.isDisconnecting}>
            {gh.isDisconnecting ? 'Disconnecting…' : 'Disconnect'}
          </button>
        </div>
      </CollapsibleSection>

      {/* Ask form */}
      <form onSubmit={handleQuery} className="askai-composer-card">
        <textarea
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={
            isDrawingMode
              ? 'Describe what to draw (e.g., "add a node called Marketing with children SEO, Ads")…'
              : 'Type your question here…'
          }
          rows={5}
          className="query-textarea"
          aria-label="Ask Ai input"
        />

        <div className="askai-composer-actions" style={{ marginTop: 8 }}>
          <button
            type="button"
            className={`btn btn-secondary askai-mic-btn ${isRecording ? 'recording' : ''}`}
            onClick={isRecording ? handleStopRecording : handleStartRecording}
            disabled={!canRecord || isLoading || isTranscribing}
            title={canRecord ? 'Record voice prompt' : 'Voice recording is not supported in this browser'}
            aria-label={isRecording ? 'Stop recording' : 'Start voice recording'}
          >
            {isTranscribing
              ? 'Transcribing…'
              : isRecording
                ? 'Stop Mic'
                : micPermission === 'denied'
                  ? 'Enable Mic'
                  : 'Use Mic'}
          </button>
          <button type="submit" className="btn btn-primary" disabled={isLoading}>
            {isLoading ? 'Working…' : 'Ask'}
          </button>
          <button type="button" className="btn btn-secondary" onClick={handleClear} disabled={isLoading}>
            Clear
          </button>
          <button type="button" className="btn btn-secondary" onClick={handleCopy} disabled={!answer}>
            Copy
          </button>
        </div>
      </form>

      {error && (
        <div className="error askai-error-card" role="alert" style={{ marginTop: 12 }}>
          <p>{error}</p>
        </div>
      )}

      {answer && (
        <div className="ai-answer answer askai-answer-card" style={{ marginTop: 16 }}>
          <h3>Answer:</h3>
          <p>{answer}</p>
        </div>
      )}

      {agentEnabled && <AgentTimeline steps={steps} isLoading={isLoading} />}
      {!!aacTimelineSteps.length && <AgentTimeline steps={aacTimelineSteps} isLoading={false} />}
    </div>
  );
}
