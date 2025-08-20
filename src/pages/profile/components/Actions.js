import React from 'react';

export default function Actions({ isNavigating, onViewFeed }) {
  return (
    <div className="profile-actions">
      <button
        className="view-feed-button btn btn-primary"
        onClick={onViewFeed}
        disabled={isNavigating}
        aria-disabled={isNavigating}
        aria-label="View Shared Feed"
      >
        {isNavigating ? 'Navigating...' : 'View Feed'}
      </button>
    </div>
  );
}
