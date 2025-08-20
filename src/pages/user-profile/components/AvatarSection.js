import React from 'react';

export default function AvatarSection({ avatarPreview, onPickFile, onFileChange, fileInputRef }) {
  return (
    <div className="avatar-section">
      <img
        src={avatarPreview || '/default-avatar.jpg'}
        alt="User Avatar"
        className="avatar-preview"
      />
      <input
        type="file"
        accept="image/*"
        onChange={onFileChange}
        ref={fileInputRef}
        style={{ display: 'none' }}
        aria-label="Upload avatar"
      />
      <button
        type="button"
        className="btn btn-secondary upload-avatar-button"
        onClick={onPickFile}
        aria-label="Change Avatar"
      >
        Change Avatar
      </button>
    </div>
  );
}
