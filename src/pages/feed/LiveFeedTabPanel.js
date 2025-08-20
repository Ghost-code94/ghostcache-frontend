// src/pages/feed/LiveFeedTabPanel.js
import React from 'react';
import LiveFeedSection from '../../components/feed/LiveFeedSection';

export default function LiveFeedTabPanel({
  liveFeedItems,
  toggleLike,
  handleToggleComments,
  visibleComments,
  currentUserId,
  handleDelete,
  cacheBustValues,
}) {
  return (
    <LiveFeedSection
      liveFeedItems={liveFeedItems}
      toggleLike={toggleLike}
      handleToggleComments={handleToggleComments}
      visibleComments={visibleComments}
      currentUserId={currentUserId}
      onDelete={handleDelete}
      cacheBustValues={cacheBustValues}
    />
  );
}
