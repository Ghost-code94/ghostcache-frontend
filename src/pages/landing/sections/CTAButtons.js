import React from 'react';

export default function CTAButtons({ onOpenCreate, onOpenLogin }) {
  return (
    <div className="hero-cta-group">
      <button
        className="btn btn-primary animated-button"
        onClick={onOpenCreate}
        aria-label="Open Create Account Modal"
      >
        Start with the mindmap
      </button>

      <button
        className="btn btn-secondary animated-button"
        onClick={onOpenLogin}
        aria-label="Open Login Modal"
      >
        Log in
      </button>
      <a className="hero-text-link" href="#features">
        See how teams use Ghostcache
      </a>
    </div>
  );
}
