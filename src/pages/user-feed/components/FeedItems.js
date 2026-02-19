import React from 'react';
import FeedItemCard from './FeedItemCard';

export default function FeedItems({ items }) {
  if (!items?.length) return <p className="empty-state">No feed items available.</p>;

  return (
    <div className="feed-items">
      {items.map((item) => (
        <FeedItemCard key={item.id} item={item} />
      ))}
    </div>
  );
}
