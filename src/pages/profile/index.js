// src/pages/profile/ProfilePage.jsx (or wherever ProfilePage lives)
import React from 'react';
import './Profile.css';
import { ToastContainer } from 'react-toastify';

import { useProfile } from './useProfile';
import Loading from './components/Loading';
import ErrorState from './components/ErrorState';
import Header from './components/Header';
import Details from './components/Details';
import Actions from './components/Actions';

import { UI } from '../../ui/constants';

export default function ProfilePage() {
  const s = useProfile();
  const toastProps = UI.toast;

  if (s.loading) {
    return (
      <div className="gc-profile">
        <Loading />
        <ToastContainer {...toastProps} />
      </div>
    );
  }

  if (s.error) {
    return (
      <div className="gc-profile">
        <ErrorState message={s.error} onBack={s.goBackToInbox} />
        <ToastContainer {...toastProps} />
      </div>
    );
  }

  if (!s.profileData) {
    return (
      <div className="gc-profile">
        <p className="gc-profile__empty">No profile data available.</p>
        <button onClick={s.goBackToInbox} className="gc-profile__btn gc-profile__btn--secondary" type="button">
          Back to Inbox
        </button>
        <ToastContainer {...toastProps} />
      </div>
    );
  }

  return (
    <div className="gc-profile">
      <div className="gc-profile__hero">
        <Header name={s.profileData.name} avatarUrl={s.profileData.avatarUrl} />
      </div>

      <div className="gc-profile__body">
        <Details data={s.profileData} />
        <Actions isNavigating={s.isNavigating} onViewFeed={s.handleViewFeed} />
      </div>

      <ToastContainer {...toastProps} />
    </div>
  );
}