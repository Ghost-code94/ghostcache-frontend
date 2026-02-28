import React from 'react';
import { Link } from 'react-router-dom';

export default function SleekNav({ onOpenCreate, onOpenLogin }) {
  return (
    <nav className="sleek-nav" aria-label="Landing navigation">
      <a className="sleek-nav__brand" href="#home" aria-label="Ghostcache home">
        Ghostcache
      </a>

      <div className="sleek-nav__links">
        <a href="#home">Home</a>
        <a href="#features">Features</a>
        <Link to="/privacy">Privacy</Link>
        <Link to="/terms">Terms</Link>
      </div>

      <div className="sleek-nav__actions">
        <button type="button" className="sleek-nav__btn sleek-nav__btn--ghost" onClick={onOpenLogin}>
          Log in
        </button>
        <button type="button" className="sleek-nav__btn sleek-nav__btn--solid" onClick={onOpenCreate}>
          Get started
        </button>
      </div>
    </nav>
  );
}
