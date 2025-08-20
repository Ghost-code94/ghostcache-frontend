import React from 'react';

export default function AnswerBlock({ answer, onCopy }) {
  return (
    <div className="answer" aria-live="polite">
      <h3>Answer:</h3>
      <p>{answer}</p>
      <button
        onClick={onCopy}
        className="btn btn-secondary copy-button"
        aria-label="Copy answer"
      >
        Copy Answer
      </button>
    </div>
  );
}
