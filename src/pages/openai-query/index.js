import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import './OpenAiQuery.css';

import { useOpenAiQuery } from './useOpenAiQuery';
import { useGithubIntegration } from './useGithubIntegration';
import { notify } from '../../ui/toast';

import CollapsibleSection from './components/CollapsibleSection';
import ApiSettingsPanel from './components/ApiSettingsPanel';
import QueryCard from './components/QueryCard';
import ErrorBlock from './components/ErrorBlock';
import AnswerBlock from './components/AnswerBlock';

export default function OpenAiQueryPage() {
  const nav = useNavigate();

  // TEMP: replace with your real maps source
  const maps = useMemo(() => ['Open Me', 'Work Notes', 'Ideas'], []);
  const [selectedMapName, setSelectedMapName] = useState(maps[0] || '');
  const gh = useGithubIntegration();

  // ✅ Wire mapName + drawing mode into hook (premium behavior)
  const s = useOpenAiQuery({
    selectedMapName,
    isDrawingMode: undefined, // keep hook as source of truth for now
    githubRepo: gh.repo,
    githubBranch: gh.branch,
    githubConnected: gh.connected,
  });

  useEffect(() => {
    const url = new URL(window.location.href);
    const connected = url.searchParams.get('github_connected');
    const errored = url.searchParams.get('github_error');
    if (!connected && !errored) return;

    if (connected === '1') {
      notify.success('github-connected', 'GitHub connected successfully.');
      gh.refreshStatus();
    } else if (errored === '1') {
      notify.error('github-connect-error', 'GitHub connection failed.');
    }

    url.searchParams.delete('github_connected');
    url.searchParams.delete('github_error');
    nav(`${url.pathname}${url.search}${url.hash}`, { replace: true });
  }, [nav, gh.refreshStatus]);

  return (
    <div className="openai-query-container gc-premium">
      <div className="gc-hero">
        <div className="gc-hero__kicker">GhostCache AI</div>
        <h1 className="gc-hero__title">Ask AI</h1>
        <div className="gc-hero__hint">Premium answers, wired to your workspace context.</div>
      </div>

      {/* Collapsible: Target map + Drawing Mode */}
      <CollapsibleSection
        title="Target map"
        subtitle={selectedMapName ? `Selected: ${selectedMapName}` : 'Select a map for drawing mode'}
        defaultOpen={false}
        rightSlot={
          <span className={`gc-pill ${s.isDrawingMode ? 'on' : ''}`}>
            {s.isDrawingMode ? 'Drawing: ON' : 'Drawing: OFF'}
          </span>
        }
      >
        <div className="gc-grid">
          <div className="gc-field">
            <label className="gc-label" htmlFor="targetMap">Select map</label>
            <select
              id="targetMap"
              className="gc-select"
              value={selectedMapName}
              onChange={(e) => setSelectedMapName(e.target.value)}
            >
              {maps.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
            <div className="gc-help">
              Drawing mode applies changes to the selected map.
            </div>
          </div>

          <div className="gc-field">
            <div className="drawing-toggle">
              <span className="drawing-toggle__label">Drawing Mode</span>

              <span className="drawing-toggle__switch" aria-hidden="true">
                <input
                  className="drawing-toggle__checkbox"
                  type="checkbox"
                  checked={!!s.isDrawingMode}
                  onChange={s.toggleDrawingMode}
                  aria-label="Toggle drawing mode"
                />
                <span className="drawing-toggle__thumb" />
              </span>
            </div>

            <div className="gc-help">
              When ON, your question is sent as <code>/draw</code> and requires a target map.
            </div>
          </div>
        </div>
      </CollapsibleSection>

      {/* Collapsible: API Settings */}
      <CollapsibleSection
        title="API Settings"
        subtitle="Manage your AI key securely"
        defaultOpen={false}
      >
        <ApiSettingsPanel
          apiKey={s.apiKey}
          isSaving={s.isSavingApiKey}
          onChange={s.setApiKey}
          onSave={s.handleSaveApiKey}
        />
      </CollapsibleSection>

      <CollapsibleSection
        title="GitHub Code Mode"
        subtitle={gh.connected ? `Connected as ${gh.login || 'GitHub user'}` : 'Connect GitHub to edit code with Codex'}
        defaultOpen={false}
        rightSlot={
          <span className={`gc-pill ${gh.connected ? 'on' : ''}`}>
            {gh.connected ? 'GitHub: ON' : 'GitHub: OFF'}
          </span>
        }
      >
        <div className="gc-grid">
          <div className="gc-field">
            <label className="gc-label" htmlFor="github-repo">Repository</label>
            <select
              id="github-repo"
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
            <label className="gc-label" htmlFor="github-branch">Branch</label>
            <input
              id="github-branch"
              className="gc-input"
              placeholder="main"
              value={gh.branch}
              onChange={(e) => gh.setBranch(e.target.value)}
            />
            <div className="gc-help">
              Codex will clone this branch for each request.
            </div>
          </div>
        </div>

        <div className="button-group" style={{ marginTop: 12 }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={gh.connect}
            disabled={gh.isConnecting || gh.isLoadingStatus}
          >
            {gh.connected ? 'Reconnect GitHub' : 'Connect GitHub'}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={gh.saveRepoSettings}
            disabled={!gh.connected || gh.isSavingRepo}
          >
            {gh.isSavingRepo ? 'Saving…' : 'Save Repo Settings'}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={gh.disconnect}
            disabled={!gh.connected || gh.isDisconnecting}
          >
            {gh.isDisconnecting ? 'Disconnecting…' : 'Disconnect'}
          </button>
        </div>
      </CollapsibleSection>

      {/* Collapsible: Ask AI */}
      <CollapsibleSection
        title="Get crisp answers"
        defaultOpen={true}
      >
        <QueryCard
          question={s.question}
          isLoading={s.isLoading}
          onChange={s.setQuestion}
          onSubmit={s.handleQuery}
          onClear={s.handleClear}
        />

        {s.error && (
          <ErrorBlock
            message={s.error}
            isLoading={s.isLoading}
            onRetry={s.handleQuery}
          />
        )}

        {s.answer && (
          <AnswerBlock
            answer={s.answer}
            onCopy={s.handleCopy}
          />
        )}
      </CollapsibleSection>

      <div className="gc-footerRow">
        <button
          onClick={() => nav('/dashboard')}
          className="btn btn-secondary back-button"
          aria-label="Back to Dashboard"
        >
          Back to Dashboard
        </button>
      </div>
    </div>
  );
}
