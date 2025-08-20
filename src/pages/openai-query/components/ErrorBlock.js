import React from 'react';

export default function ErrorBlock({ message, isLoading, onRetry }) {
  return (
    <div className="error" role="alert">
      <p>{message}</p>
      <button
        onClick={onRetry}
        className="btn btn-primary retry-button"
        disabled={isLoading}
        aria-label="Retry question"
      >
        Retry
      </button>
    </div>
  );
}
