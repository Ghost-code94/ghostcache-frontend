import React from 'react';
import './UserProfile.css';
import 'react-toastify/dist/ReactToastify.css';

import { useUserProfile } from './useUserProfile';
import Loading from './components/Loading';
import AvatarSection from './components/AvatarSection';
import ProfileFormFields from './components/ProfileFormFields';
import FormActions from './components/FormActions';

export default function UserProfilePage() {
  const s = useUserProfile();

  if (s.authLoading || s.loading) {
    return (
      <div className="user-profile">
        <Loading />
      </div>
    );
  }

  return (
    <div className="user-profile">
      <div className="profile-header">
        <h2>Edit Profile</h2>
      </div>
      {s.error && (
        <p className="error" role="alert">
          {s.error}
        </p>
      )}
      <form onSubmit={s.handleSubmit} className="profile-form" aria-label="Edit Profile Form">
        <AvatarSection
          avatarPreview={s.avatarPreview}
          onPickFile={() => s.fileInputRef.current?.click()}
          onFileChange={s.handleAvatarChange}
          fileInputRef={s.fileInputRef}
        />

        <ProfileFormFields
          profile={s.profile}
          errors={s.errors}
          onChange={s.handleChange}
        />

        <FormActions
          isBusy={s.loading || s.avatarPreparing}
          onDelete={s.handleDeleteAccount}
        />
      </form>
    </div>
  );
}
