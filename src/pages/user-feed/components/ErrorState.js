import React from 'react';

export default function ErrorState({ message, onBack }) {
  return (
    <div className="error-container">
      <p className="error-message">{message}</p>
      <button onClick={onBack} className="btn btn-secondary">
        Back to Inbox
      </button>
    </div>
  );
}
