import React from 'react';

export default function ErrorState({ message, onBack }) {
  return (
    <div className="error-state">
      <p className="error">{message}</p>
      <button onClick={onBack} className="btn btn-secondary">
        Back to Inbox
      </button>
    </div>
  );
}
