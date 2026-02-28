import React from 'react';
import ghcacheImage from '../../../assets/ghostcachelogo_new.png';

export default function Hero() {
  return (
    <header className="hero-shell" data-aos="fade-up">
      <img src={ghcacheImage} alt="Ghostcache" className="ghcache-logo" />
      <p className="hero-kicker">Private Collaboration + Agentic AI</p>
      <div className="hero-copy-glass">
        <h1 className="hero-title">
          Turn ideas into executable maps, messages, and workflows in minutes.
        </h1>
        <p className="hero-subtitle">
          Ghostcache combines encrypted collaboration, real-time mind maps, and AI actions so your team can move from
          planning to execution without context switching.
        </p>
      </div>

      <div className="hero-proof" aria-label="Trust indicators">
        <span>End-to-end encrypted</span>
        <span>Realtime collaboration</span>
        <span>AI map + email actions</span>
      </div>
    </header>
  );
}
