import React from 'react';
import { useNavigate } from 'react-router-dom';
import './OpenAiQuery.css';
import { useOpenAiQuery } from './useOpenAiQuery';

import ApiSettingsPanel from './components/ApiSettingsPanel';
import QueryCard from './components/QueryCard';
import ErrorBlock from './components/ErrorBlock';
import AnswerBlock from './components/AnswerBlock';

export default function OpenAiQueryPage() {
  const nav = useNavigate();
  const s = useOpenAiQuery();

  return (
    <div className="openai-query-container">
      <div className="api-settings-toggle">
        <button
          onClick={s.toggleApiSettings}
          className="btn btn-secondary"
          aria-expanded={s.isApiSettingsOpen}
          aria-controls="api-settings-panel"
        >
          {s.isApiSettingsOpen ? 'Hide API Settings' : 'Show API Settings'}
        </button>
      </div>

      {s.isApiSettingsOpen && (
        <ApiSettingsPanel
          apiKey={s.apiKey}
          isSaving={s.isSavingApiKey}
          onChange={s.setApiKey}
          onSave={s.handleSaveApiKey}
        />
      )}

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

      <button
        onClick={() => nav('/dashboard')}
        className="btn btn-secondary back-button"
        aria-label="Back to Dashboard"
      >
        Back to Dashboard
      </button>
    </div>
  );
}
