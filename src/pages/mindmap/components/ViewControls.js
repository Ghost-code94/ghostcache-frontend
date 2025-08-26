// src/pages/mindmap/components/ViewControls.js
import React from 'react';

export default function ViewControls({ onFit, onReset, style }) {
  return (
    <div
      style={{
        position: 'absolute',
        right: 12,
        bottom: 140, // default if caller doesn’t pass style.bottom
        display: 'flex',
        gap: 8,
        zIndex: 6,
        ...(style || {})
      }}
    >
      <button
        type="button"
        onClick={onFit}
        title="Fit to content"
        style={{
          background: '#11182b',
          color: '#e6ebff',
          border: '1px solid #26314f',
          borderRadius: 6,
          padding: '6px 10px',
          cursor: 'pointer'
        }}
      >
        Fit
      </button>
      <button
        type="button"
        onClick={onReset}
        title="Reset view"
        style={{
          background: '#11182b',
          color: '#e6ebff',
          border: '1px solid #26314f',
          borderRadius: 6,
          padding: '6px 10px',
          cursor: 'pointer'
        }}
      >
        Reset
      </button>
    </div>
  );
}
