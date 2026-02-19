import React from 'react';

export default function Header({ displayName }) {
  return (
    <div className="header shared-feed-header row">
      <h1 className="shared-feed-title">{displayName}'s Feed</h1>
    </div>
  );
}
