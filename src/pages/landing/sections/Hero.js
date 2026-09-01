import React from 'react';
import ghcacheImage from '../../../assets/ghostcache-node-logo.svg';

const HERO_SIGNALS = [
  'Visual planning that stays organized',
  'Live collaboration around the same map',
  'AI that helps move work forward',
];

const MIND_MAP_TUTORIAL_URL = '/tutorials/create-and-navigate-mind-maps.mp4';

export default function Hero() {
  return (
    <header className="hero-shell" data-aos="fade-up">
      <div className="ghcache-brandLockup" aria-label="GhostCache">
        <img src={ghcacheImage} alt="" aria-hidden="true" className="ghcache-logo" />
        <span className="ghcache-wordmark">GhostCache</span>
      </div>
      <p className="hero-kicker">Visual Workspace for Teams</p>
      <div className="hero-copy-glass">
        <h1 className="hero-title">
          Turn scattered ideas into a shared map your team can actually execute.
        </h1>
        <p className="hero-subtitle">
          GhostCache gives teams one calm place to map strategy, align in real time, and use AI without losing the
          structure of the work. It is built for turning messy planning into clear next steps.
        </p>
        <div className="hero-tutorial">
          <video
            className="hero-tutorial__video"
            src={MIND_MAP_TUTORIAL_URL}
            aria-label="How to create and navigate mind maps in GhostCache"
            controls
            playsInline
            preload="metadata"
          >
            Your browser does not support MP4 video playback.
          </video>
        </div>
        <div className="hero-summary" aria-label="GhostCache value summary">
          {HERO_SIGNALS.map((item) => (
            <span key={item} className="hero-summary__chip">{item}</span>
          ))}
        </div>
      </div>

      <div className="hero-proof" aria-label="Trust indicators">
        <span>Plan visually</span>
        <span>Collaborate live</span>
        <span>Keep context in one place</span>
      </div>
    </header>
  );
}
