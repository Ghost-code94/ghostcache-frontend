// src/pages/stories/StoryModal.js
import React from 'react';
import StoryViewer from '../../pages/StoryViewer'; // adjust if your path differs

export default function StoryModal({ storyUserId, onClose }) {
  return (
    <div className="modal-overlay" role="dialog" aria-modal="true">
      <div className="modal-content">
        <button onClick={onClose} className="close-btn" aria-label="Close stories modal">
          ×
        </button>
        <StoryViewer id={storyUserId} />
      </div>
    </div>
  );
}
