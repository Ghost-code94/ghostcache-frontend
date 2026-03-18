// src/components/topbar/parts/Logo.jsx
import React from 'react';
import { Link } from 'react-router-dom';
import logo from '../../../assets/ghostcache-node-logo.svg';

export default function Logo() {
  return (
    <div className="gc-topbar__logo">
      <Link to="/dashboard" className="gc-topbar__logoLink" aria-label="Go to dashboard">
        <img className="gc-topbar__logoImg" src={logo} alt="" aria-hidden="true" />
        <span className="gc-topbar__logoText">GhostCache</span>
      </Link>
    </div>
  );
}
