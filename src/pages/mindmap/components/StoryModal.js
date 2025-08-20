import React from 'react';
import StoryViewer from '../../../pages/StoryViewer';

const modalStyles = {
  overlay: {
    position: 'fixed',
    inset: 0,
    background: 'rgba(0,0,0,0.5)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
  },
  content: {
    position: 'relative',
    background: '#fff',
    padding: '1.5rem',
    borderRadius: 8,
    maxWidth: '90vw',
    maxHeight: '90vh',
    overflow: 'auto',
  },
  closeBtn: {
    position: 'absolute',
    top: '0.5rem',
    right: '0.5rem',
    background: 'transparent',
    border: 'none',
    fontSize: '1.25rem',
    cursor: 'pointer',
  },
};

export default function StoryModal({ storyUserId, canDeleteOwnStory, onClose }) {
  return (
    <div style={modalStyles.overlay} role="dialog" aria-modal="true" aria-label="Story viewer">
      <div style={modalStyles.content}>
        <button style={modalStyles.closeBtn} onClick={onClose} aria-label="Close story viewer">
          &times;
        </button>
        <StoryViewer id={storyUserId} onDeleted={onClose} canDelete={canDeleteOwnStory} />
      </div>
    </div>
  );
}
