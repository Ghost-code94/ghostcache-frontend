import React from 'react';

export default function ApiSettingsPanel({ apiKey, isSaving, onChange, onSave }) {
  return (
    <div id="api-settings-panel" className="card api-settings">
      <h2>AI API Settings</h2>
      <div className="api-key-input">
        <label htmlFor="apiKey">API Key</label>
        <input
          type="text"
          id="apiKey"
          value={apiKey}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Enter your OpenAI API key"
        />
        <div className="button-group">
          <button
            onClick={onSave}
            className="btn btn-secondary"
            disabled={isSaving}
          >
            {isSaving ? <span className="spinner" aria-hidden="true"></span> : 'Save API Key'}
          </button>
        </div>
      </div>
    </div>
  );
}
