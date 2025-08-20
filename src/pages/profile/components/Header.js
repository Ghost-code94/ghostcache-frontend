import React from 'react';

export default function Header({ name, avatarUrl }) {
  return (
    <div className="profile-header">
      {avatarUrl && (
        <img src={avatarUrl} alt={`${name}'s avatar`} className="avatar-image" />
      )}
      <h2 className="profile-name">{name}</h2>
    </div>
  );
}
