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
      <div className="shared-feed-page page">
        <div className="container">
          <div className="loading">
            <div className="spinner" />
            <p>Loading feed...</p>
          </div>
        </div>
      </div>
    );
  }

  if (s.error) {
    return (
      <div className="shared-feed-page page">
        <div className="container">
          <p className="error">{s.error}</p>
        </div>
      </div>
    );
  }

  if (!s.userInfo) {
    return (
      <div className="shared-feed-page page">
        <div className="container">
          <p className="empty-state">No user info.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="shared-feed-page page">
      <div className="container shared-feed-layout">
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
    </div>
  );
}
