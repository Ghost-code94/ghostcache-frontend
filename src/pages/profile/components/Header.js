import React from 'react';

export default function Header({ name, avatarUrl }) {
  const initials = name
    ? name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()
    : '?';

  return (
    <div className="profile-header">
      <div className="profile-header__avatarWrap">
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt={`${name}'s avatar`}
            className="avatar-image"
          />
        ) : (
          <div className="avatar-fallback">
            {initials}
          </div>
        )}
      </div>

      <div className="profile-header__text">
        <h2 className="profile-name">{name}</h2>
        <div className="profile-subtitle">GhostCache Member</div>
      </div>
    </div>
  );
}
