import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import './OpenAiQuery.css';

import { useOpenAiQuery } from './useOpenAiQuery';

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

  // ✅ Wire mapName + drawing mode into hook (premium behavior)
  const s = useOpenAiQuery({
    selectedMapName,
    isDrawingMode: undefined, // keep hook as source of truth for now
  });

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

      {/* Collapsible: Ask AI */}
      <CollapsibleSection
        title="Ask AI"
        subtitle="Ask anything. Get crisp answers."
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
