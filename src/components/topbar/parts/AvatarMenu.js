// src/components/topbar/parts/AvatarMenu.jsx
import React from 'react';

export default function AvatarMenu({ user, open, setOpen, onUploadStory, onEditProfile, avatarRef }) {
  if (!user) return null;

  return (
    <div className="gc-topbar__avatar" ref={avatarRef}>
      <button
        type="button"
        className="gc-topbar__avatarBtn"
        onClick={() => setOpen((o) => !o)}
        aria-label="Open user menu"
        aria-expanded={open}
      >
        <img
          src={user.avatarUrl || '/default-avatar.jpg'}
          alt={`${user.firstName} ${user.lastName}'s avatar`}
          className="gc-topbar__avatarImg"
        />
      </button>

      {open && (
        <div className="gc-topbar__avatarMenu" role="menu">
          <button type="button" onClick={() => { setOpen(false); onUploadStory(); }} role="menuitem">
            Upload Story
          </button>
          <button type="button" onClick={() => { setOpen(false); onEditProfile(); }} role="menuitem">
            Edit Profile
          </button>
        </div>
      )}
    </div>
  );
}
