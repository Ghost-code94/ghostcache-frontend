import React from 'react';
import ImageWithFallback from '../../../utils/ImageWithFallback';

export default function UserProfile({ userInfo, displayName, cacheBustValues, buildImageUrl }) {
  return (
    <div className="user-profile shared-user-profile card">
      <ImageWithFallback
        src={buildImageUrl(userInfo.avatarUrl, userInfo.id, cacheBustValues, '/default-avatar.jpg')}
        fallbackSrc="/default-avatar.jpg"
        alt={`${displayName}'s avatar`}
        className="feed-avatar avatar"
      />
      <div className="user-details">
        <h2 className="shared-user-name">{displayName}</h2>
        {userInfo.email ? <p className="shared-user-meta">{userInfo.email}</p> : null}
        <p className="shared-user-bio">{userInfo.bio}</p>
      </div>
    </div>
  );
}
