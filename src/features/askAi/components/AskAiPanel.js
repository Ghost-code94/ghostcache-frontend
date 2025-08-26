// src/features/askAi/components/AskAiPanel.jsx
import React from 'react';
import { useOpenAiQuery } from '../../../pages/openai-query/useOpenAiQuery';

export default function AskAiPanel({ isDrawingMode, selectedMapName }) {
  // Drive the hook with the selected map and drawing-mode from the parent
  const {
    question,
    answer,
    apiKey,
    isLoading,
    isSavingApiKey,
    error,
    isApiSettingsOpen,
    // internal toggle is still available from the hook, but we rely on the parent toggling now
    setQuestion,
    setApiKey,
    toggleApiSettings,
    handleClear,
    handleCopy,
    handleQuery,
    handleSaveApiKey,
  } = useOpenAiQuery({ selectedMapName, isDrawingMode });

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
    </div>
  );
}
