// src/components/topbar/parts/ThemeToggle.jsx
import React from 'react';

export default function ThemeToggle({ icon, onToggle, hiddenOnMobile }) {
  return (
    <button
      className={`theme-toggle ${hiddenOnMobile ? 'mobile-hidden' : ''}`}
      onClick={onToggle}
      aria-label="Toggle theme"
    >
      {icon}
    </button>
  );
}
