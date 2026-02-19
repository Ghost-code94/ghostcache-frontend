import React from 'react';

export default function FeedItemCard({ item }) {
  return (
    <div className="feed-item card card--lift">
      <div className="feed-header row">
        {item.authorAvatarUrl && (
          <img
            src={item.authorAvatarUrl}
            alt={`${item.authorName}'s avatar`}
            className="feed-avatar avatar"
          />
        )}
        <div className="feed-meta">
          <h3 className="feed-author">{item.authorName}</h3>
          <p className="feed-timestamp">{new Date(item.timestamp).toLocaleString()}</p>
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

      <div className="feed-actions actions">
        <span>👍 {item.likesCount}</span>
        <span>💬 {item.commentsCount}</span>
        <span>🔄 {item.sharesCount}</span>
      </div>
    </div>
  );
}
