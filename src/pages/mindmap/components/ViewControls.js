// src/pages/mindmap/components/ViewControls.js
import React from 'react';

export default function ViewControls({ onFit, onReset, style }) {
  return (
    <div className="mm-controls" style={style || {}}>
      <button type="button" onClick={onFit} title="Fit to content" className="mm-controlBtn">
        Fit
      </button>
      <button type="button" onClick={onReset} title="Reset view" className="mm-controlBtn">
        Reset
      </button>
    </div>
  );
}