// src/components/topbar/parts/ThemeToggle.jsx
import React from 'react';

export default function ThemeToggle({ icon, onToggle, hiddenOnMobile }) {
  return (
    <button
      className={`gc-topbar__iconBtn gc-topbar__themeBtn ${hiddenOnMobile ? 'is-hidden-mobile' : ''}`}
      onClick={onToggle}
      aria-label="Toggle theme"
      type="button"
    >
      {icon}
    </button>
  );
}
