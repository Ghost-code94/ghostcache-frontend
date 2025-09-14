import React from 'react';
import ImageWithFallback from '../../../utils/ImageWithFallback';

export default function UserProfile({ userInfo, displayName, cacheBustValues, buildImageUrl }) {
  return (
    <div className="user-profile">
      <ImageWithFallback
        src={buildImageUrl(userInfo.avatarUrl, userInfo.id, cacheBustValues, '/default-avatar.jpg')}
        fallbackSrc="/default-avatar.jpg"
        alt={`${displayName}'s avatar`}
        className="feed-avatar"
      />
      <div className="user-details">
        <h2>{displayName}</h2>
        <p>{userInfo.email}</p>
        <p>{userInfo.bio}</p>
      </div>
    </div>
  );
}
