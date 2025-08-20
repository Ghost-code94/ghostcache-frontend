// src/components/topbar/parts/AvatarMenu.jsx
import React from 'react';

export default function AvatarMenu({ user, open, setOpen, onUploadStory, onEditProfile, avatarRef }) {
  if (!user) return null;
  return (
    <div className="user-avatar" ref={avatarRef} style={{ position: 'relative' }}>
      <img
        src={user.avatarUrl || '/default-avatar.jpg'}
        alt={`${user.firstName} ${user.lastName}'s avatar`}
        className="avatar-image"
        onClick={() => setOpen(o => !o)}
        style={{ cursor: 'pointer' }}
      />
      {open && (
        <div className="avatar-menu">
          <button onClick={() => { setOpen(false); onUploadStory(); }}>
            Upload Story
          </button>
          <button onClick={() => { setOpen(false); onEditProfile(); }}>
            Edit Profile
          </button>
        </div>
      )}
    </div>
  );
}
