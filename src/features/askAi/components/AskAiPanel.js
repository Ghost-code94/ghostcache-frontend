import React from 'react';
import { useAskAi } from '../hooks/useAskAi';

export default function AskAiPanel() {
  const { state, setQuestion, submit, clear } = useAskAi();
  const { question, answer, loading, error } = state;

  return (
    <div className="ask-ai-section" role="tabpanel" aria-labelledby="tab-ask-ai">
      <h2>Ask Ai</h2>
      <form onSubmit={submit}>
        <textarea
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Type your question here..."
          rows={5}
          className="query-textarea"
          aria-label="Ask Ai input"
        />
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? 'Querying...' : 'Ask'}
          </button>
          <button type="button" className="btn" onClick={clear} disabled={loading}>
            Clear
          </button>
        </div>
      </form>

      {error && (
        <div className="error" role="alert" style={{ marginTop: 12 }}>
          <p>{error}</p>
        </div>
      )}

      {answer && (
        <div className="ai-answer" style={{ marginTop: 16 }}>
          <h3>Answer:</h3>
          <p>{answer}</p>
        </div>
      )}
    </div>
  );
}
