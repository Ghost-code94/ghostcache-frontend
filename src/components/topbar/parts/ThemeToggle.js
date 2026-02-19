// src/components/topbar/parts/ThemeToggle.jsx
import React from 'react';

export default function ThemeToggle({ icon, onToggle, hiddenOnMobile }) {
  return (
    <button
      type="button"
      className={`gc-topbar__themeToggle ${hiddenOnMobile ? 'gc-topbar__hideOnMenu' : ''}`}
      onClick={onToggle}
      aria-label="Toggle theme"
    >
      {icon}
    </button>
  );
}
