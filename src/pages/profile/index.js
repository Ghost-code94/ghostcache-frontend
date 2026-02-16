import React from 'react';
import './Profile.css'; // or keep your existing Profile.css
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

import { useProfile } from './useProfile';
import Loading from './components/Loading';
import ErrorState from './components/ErrorState';
import Header from './components/Header';
import Details from './components/Details';
import Actions from './components/Actions';

export default function ProfilePage() {
  const s = useProfile();

  if (s.loading) {
    return (
      <div className="profile-page">
        <Loading />
        <ToastContainer />
      </div>
    );
  }

  if (s.error) {
    return (
      <div className="profile-page">
        <ErrorState message={s.error} onBack={s.goBackToInbox} />
        <ToastContainer />
      </div>
    );
  }

  if (!s.profileData) {
    return (
      <div className="profile-page">
        <p>No profile data available.</p>
        <button onClick={s.goBackToInbox} className="btn btn-secondary">
          Back to Inbox
        </button>
        <ToastContainer />
      </div>
    );
  }

  return (
    <div className="profile-page gc-premium-profile">
  
      <div className="profile-hero">
        <Header
          name={s.profileData.name}
          avatarUrl={s.profileData.avatarUrl}
        />
      </div>
  
      <div className="profile-body">
        <Details data={s.profileData} />
        <Actions
          isNavigating={s.isNavigating}
          onViewFeed={s.handleViewFeed}
        />
      </div>
  
      <ToastContainer />
    </div>
  );  
}