import React from 'react';

export default function Header({ displayName }) {
  return (
    <div className="header">
      <h1>{displayName}'s Feed</h1>
    </div>
  );
}
