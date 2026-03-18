import React from 'react';
import { Link } from 'react-router-dom';
import GoogleSignInButton from '../components/GoogleSignInButton';
import brandMark from '../../../assets/ghostcache-node-logo.svg';

export default function SleekNav({ onOpenCreate, onOpenLogin, onGoogleClick, googleBusy }) {
  return (
    <nav className="sleek-nav" aria-label="Landing navigation">
      <a className="sleek-nav__brand" href="#home" aria-label="Ghostcache home">
        <img className="sleek-nav__brandMark" src={brandMark} alt="" aria-hidden="true" />
        <span className="sleek-nav__brandText">GhostCache</span>
      </a>

      <div className="sleek-nav__links">
        <a href="#home">Home</a>
        <a href="#features">Features</a>
        <Link to="/privacy">Privacy</Link>
        <Link to="/terms">Terms</Link>
      </div>

      <div className="sleek-nav__actions">
        <GoogleSignInButton
          onClick={onGoogleClick}
          isLoading={googleBusy}
          variant="icon"
          size={32}
          label="Continue with Google"
          className="sleek-nav__google-btn"
        />
        <button type="button" className="sleek-nav__btn sleek-nav__btn--ghost" onClick={onOpenLogin}>
          Log in
        </button>
        <button type="button" className="sleek-nav__btn sleek-nav__btn--solid" onClick={onOpenCreate}>
          Open workspace
        </button>
      </div>
    </nav>
  );
}
