import React from 'react';

export default function FixedQuickButtons({ onChat, onSupport }) {
  return (
    <div className="fixed-buttons">
      <button className="btn btn-success animated-button" onClick={onChat} aria-label="Open Chat">Chat</button>
      <button className="btn btn-danger animated-button" onClick={onSupport} aria-label="Open Support">Support</button>
    </div>
  );
}
