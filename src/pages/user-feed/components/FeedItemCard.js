import React from 'react';

export default function FeedItemCard({ item }) {
  return (
    <div className="feed-item">
      <div className="feed-header">
        {item.authorAvatarUrl && (
          <img
            src={item.authorAvatarUrl}
            alt={`${item.authorName}'s avatar`}
            className="feed-avatar"
          />
        )}
        <div>
          <h3>{item.authorName}</h3>
          <p>{new Date(item.timestamp).toLocaleString()}</p>
        </div>
      </div>

      <p className="feed-content">{item.content}</p>

      {item.imageUrl && (
        <img
          src={item.imageUrl}
          alt="Feed content"
          className="feed-image"
        />
      )}

      <div className="feed-actions">
        <span>👍 {item.likesCount}</span>
        <span>💬 {item.commentsCount}</span>
        <span>🔄 {item.sharesCount}</span>
      </div>
    </div>
  );
}
