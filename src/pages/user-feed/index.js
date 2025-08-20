import React from 'react';
import './UserFeed.css';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

import { useUserFeed } from './useUserFeed';
import Loading from './components/Loading';
import ErrorState from './components/ErrorState';
import FeedItems from './components/FeedItems';

export default function UserFeedPage() {
  const s = useUserFeed();

  if (s.loading) {
    return (
      <div className="user-feed-page">
        <Loading />
        <ToastContainer />
      </div>
    );
  }

  if (s.error) {
    return (
      <div className="user-feed-page">
        <ErrorState
          message={s.error}
          onBack={() => (window.location.href = '/inbox')}
        />
        <ToastContainer />
      </div>
    );
  }

  return (
    <div className="user-feed-page">
      <h2>User Feed</h2>
      <FeedItems items={s.feedItems} />
      <ToastContainer />
    </div>
  );
}
