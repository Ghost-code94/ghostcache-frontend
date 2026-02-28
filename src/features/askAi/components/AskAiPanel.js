// src/features/askAi/components/AskAiPanel.jsx
import React from 'react';
import { useOpenAiQuery } from '../../../pages/openai-query/useOpenAiQuery';
import { useAgentThread } from '../hooks/useAgentThread';
import AgentTimeline from './AgentTimeline';
import CollapsibleSection from '../../../pages/openai-query/components/CollapsibleSection';
import { useGithubIntegration } from '../../../pages/openai-query/useGithubIntegration';

export default function AskAiPanel({ isDrawingMode, selectedMapName }) {
  const agentEnabled =
    String(process.env.REACT_APP_AGENT_V1 || '').toLowerCase() === 'true';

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

  const active = agentEnabled ? agent : legacy;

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
    handleSaveApiKey,
  } = active;

  return (
    <div className="ask-ai-section" role="tabpanel" aria-labelledby="tab-ask-ai">
      <h2>Ask Ai</h2>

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
            <input
              id="askai-github-repo"
              className="gc-input"
              placeholder="owner/repo"
              value={gh.repo}
              onChange={(e) => gh.setRepo(e.target.value)}
            />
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
      <form onSubmit={handleQuery}>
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

        <div className="button-group" style={{ marginTop: 8 }}>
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
        <div className="error" role="alert" style={{ marginTop: 12 }}>
          <p>{error}</p>
        </div>
      )}

      {answer && (
        <div className="ai-answer answer" style={{ marginTop: 16 }}>
          <h3>Answer:</h3>
          <p>{answer}</p>
        </div>
      )}

      {agentEnabled && <AgentTimeline steps={steps} isLoading={isLoading} />}
    </div>
  );
}
