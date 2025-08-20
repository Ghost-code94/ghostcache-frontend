import React from 'react';

export default function QueryCard({ question, isLoading, onChange, onSubmit, onClear }) {
  return (
    <div className="card openai-query-card">
      <h2>Ask AI</h2>
      <form onSubmit={onSubmit}>
        <textarea
          value={question}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Type your question here... (e.g., What is the meaning of life?)"
          rows="5"
          className="query-textarea"
          aria-label="Ask OpenAI question"
        />
        <div className="button-group">
          <button
            type="submit"
            className="btn btn-primary"
            disabled={isLoading}
            aria-label="Submit question"
          >
            {isLoading ? <span className="spinner" aria-hidden="true"></span> : 'Ask'}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClear}
            aria-label="Clear question"
          >
            Clear
          </button>
        </div>
      </form>
    </div>
  );
}
