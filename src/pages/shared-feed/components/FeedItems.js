import React from 'react';
import FeedItem from '../../../components/feed/FeedItem'; // reuse your existing component

export default function FeedItems({
  feedItems,
  cacheBustValues,
  visibleComments,
  onToggleComments,
  onLike,
  onDelete,
  buildImageUrl,
}) {
  if (!feedItems?.length) return <p className="empty-state">No feed items to display.</p>;

  return (
    <div className="feed-items shared-feed-items">
      {feedItems.map((item) => (
        <FeedItem
          key={item.id}
          item={{
            ...item,
            authorAvatarUrl: buildImageUrl(
              item.authorAvatarUrl,
              item.authorId,
              cacheBustValues,
              '/default-avatar.jpg'
            ),
            likedByCurrentUser: item.liked,
          }}
          toggleLike={onLike}
          handleToggleComments={onToggleComments}
          visibleComments={visibleComments}
          onDelete={onDelete}
          showLikeButton={true}
        />
      ))}
    </div>
  );
}
