// src/components/topbar/parts/AvatarMenu.jsx
import React from 'react';

export default function AvatarMenu({
  user,
  open,
  setOpen,
  onUploadStory,
  onEditProfile,
  avatarRef,
}) {
  if (!user) return null;

  const displayName = `${user.firstName || ''} ${user.lastName || ''}`.trim() || 'User';

  return (
    <div className="gc-topbar__avatarWrap" ref={avatarRef}>
      <button
        type="button"
        className="gc-topbar__avatarBtn"
        onClick={() => setOpen((o) => !o)}
        aria-label="Open user menu"
        aria-expanded={open}
      >
        <img
          src={user.avatarUrl || '/default-avatar.jpg'}
          alt={`${displayName}'s avatar`}
          className="gc-topbar__avatarImg"
        />
      </button>

      {open && (
        <div className="gc-topbar__avatarMenu" role="menu" aria-label="User menu">
          <button
            type="button"
            className="gc-topbar__avatarItem"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onUploadStory();
            }}
          >
            Upload Story
          </button>

          <button
            type="button"
            className="gc-topbar__avatarItem"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onEditProfile();
            }}
          >
            Edit Profile
          </button>
        </div>
      )}
    </div>
  );
}
