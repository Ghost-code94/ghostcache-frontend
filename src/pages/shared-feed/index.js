import React from 'react';
import './SharedFeed.css';

import { useSharedFeed } from './useSharedFeed';
import Header from './components/Header';
import UserProfile from './components/UserProfile';
import FeedItems from './components/FeedItems';

export default function SharedFeedPage() {
  const s = useSharedFeed();

  if (s.loading) {
    return (
      <div className="shared-feed-page">
        <p className="loading">Loading feed...</p>
      </div>
    );
  }

  if (s.error) {
    return (
      <div className="shared-feed-page">
        <p className="error-message">{s.error}</p>
      </div>
    );
  }

  if (!s.userInfo) {
    return (
      <div className="shared-feed-page">
        <p>No user info.</p>
      </div>
    );
  }

  return (
    <div className="shared-feed-page">
      <Header displayName={s.displayName} />
      <UserProfile
        userInfo={s.userInfo}
        displayName={s.displayName}
        cacheBustValues={s.cacheBustValues}
        buildImageUrl={s.buildImageUrl}
      />
      <FeedItems
        feedItems={s.feedItems}
        cacheBustValues={s.cacheBustValues}
        visibleComments={s.visibleComments}
        onToggleComments={s.handleToggleComments}
        onLike={s.handleLike}
        onDelete={s.handleDelete}
        buildImageUrl={s.buildImageUrl}
      />
    </div>
  );
}
