import React from 'react';
import ghcacheImage from '../../../assets/ghostcachelogo_new.png';

export default function Hero() {
  return (
    <header className="hero-shell" data-aos="fade-up">
      <img src={ghcacheImage} alt="Ghostcache" className="ghcache-logo" />
      <p className="hero-kicker">Private Collaboration + Agentic AI</p>
      <div className="hero-copy-glass">
        <h1 className="hero-title">
          Ghostcache AI acts on your plan in real time.
        </h1>
        <p className="hero-subtitle">
          Ghostcache can update your live mind map, execute next steps, and keep collaborators synced instantly.
          Your maps, messages, and AI actions are protected with end-to-end encryption, so only your team can read them.
        </p>
      </div>

      <div className="hero-proof" aria-label="Trust indicators">
        <span>Agent-updated live maps</span>
        <span>End-to-end encrypted collaboration</span>
      </div>
    </header>
  );
}
