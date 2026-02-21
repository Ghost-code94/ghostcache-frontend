import { useEffect, useRef, useState, useContext, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../../utils/api';
import { AuthContext } from '../../context/AuthContext';
import { WebSocketContext } from '../../context/WebSocketContext';

const isUnauthorized = (err) =>
  err?.status === 401 || err?.errorCode === 'UNAUTHORIZED' || err?.message === 'Unauthorized';

export function useUserProfile() {
  const navigate = useNavigate();
  const { user, loading: authLoading, setUser } = useContext(AuthContext);
  const { sendAvatarUpdate } = useContext(WebSocketContext);

  const [profile, setProfile] = useState({
    firstName: '',
    lastName: '',
    phoneNumber: '',
    address: '',
    dateOfBirth: '',
    bio: '',
    avatarUrl: '',
  });

  const [loading, setLoading] = useState(true);
  const [errors, setErrors] = useState({});
  const [avatarPreview, setAvatarPreview] = useState(null);
  const [avatarFile, setAvatarFile] = useState(null);
  const fileInputRef = useRef(null);

  // Keep this ONLY for UI/validation/local messages (not API errors that already toast)
  const [error, setError] = useState('');

  // Fetch profile
  useEffect(() => {
    if (authLoading) return;

    if (!user) {
      navigate('/login');
      return;
    }

    let alive = true;

    (async () => {
      setLoading(true);
      setError('');
      try {
        const data = await apiFetch('user-profile', { method: 'GET' });

        if (!alive) return;

        setProfile({
          firstName: data.firstName || '',
          lastName: data.lastName || '',
          phoneNumber: data.phoneNumber || '',
          address: data.address || '',
          dateOfBirth: data.dateOfBirth ? data.dateOfBirth.split('T')[0] : '',
          bio: data.bio || '',
          avatarUrl: data.avatarUrl || '',
        });
        setAvatarPreview(data.avatarUrl || '/default-avatar.jpg');
      } catch (err) {
        if (!alive) return;

        if (isUnauthorized(err)) {
          navigate('/login');
          return;
        }

        // Don’t duplicate API toasts here.
        // If you want an inline banner for this screen specifically, keep a generic message:
        setError('Unable to load your profile right now.');
      } finally {
        if (alive) setLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [user, navigate, authLoading]);

  // Handlers
  const handleChange = useCallback((e) => {
    const { name, value } = e.target;
    setProfile((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: '' }));
    setError('');
  }, []);

  const validate = useCallback(() => {
    const next = {};
    if (!profile.firstName.trim()) next.firstName = 'First name is required';
    if (!profile.lastName.trim()) next.lastName = 'Last name is required';
    if (profile.phoneNumber && !/^\+?[1-9]\d{1,14}$/.test(profile.phoneNumber)) {
      next.phoneNumber = 'Invalid phone number format';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  }, [profile]);

  const handleAvatarChange = useCallback((e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      // Local validation message is perfect here
      setError('Please select a valid image file.');
      return;
    }

    setError('');
    setAvatarFile(file);

    const reader = new FileReader();
    reader.onloadend = () => setAvatarPreview(reader.result);
    reader.readAsDataURL(file);
  }, []);

  const handleSubmit = useCallback(
    async (e) => {
      e.preventDefault();

      setError('');
      if (!validate()) {
        setError('Please fix the errors in the form.');
        return;
      }

      setLoading(true);

      // Upload avatar first if needed
      if (avatarFile) {
        try {
          const formDataAvatar = new FormData();
          formDataAvatar.append('avatar', avatarFile);

          const uploadResponse = await apiFetch('upload/avatar', {
            method: 'POST',
            body: formDataAvatar,
          });

          if (!uploadResponse?.imageUrl) {
            // This is a “logic” failure more than a server error, so inline is fine
            setError('Failed to upload new avatar.');
            setLoading(false);
            return;
          }

          setAvatarPreview(uploadResponse.imageUrl);
          sendAvatarUpdate(Date.now().toString());
        } catch (err) {
          if (isUnauthorized(err)) {
            navigate('/login');
          }
          // Otherwise: centralized toasts handle it
          setLoading(false);
          return;
        }
      }

      // Update profile
      try {
        const formDataProfile = new FormData();
        formDataProfile.append('firstName', profile.firstName.trim());
        formDataProfile.append('lastName', profile.lastName.trim());
        if (profile.phoneNumber.trim()) formDataProfile.append('phoneNumber', profile.phoneNumber.trim());
        if (profile.address.trim()) formDataProfile.append('address', profile.address.trim());
        if (profile.dateOfBirth) formDataProfile.append('dateOfBirth', profile.dateOfBirth);
        if (profile.bio.trim()) formDataProfile.append('bio', profile.bio.trim());

        const data = await apiFetch('user-profile', {
          method: 'PUT',
          body: formDataProfile,
        });

        if (data?.user) {
          setUser(data.user);
        } else {
          // Best-effort refresh, but don’t double-toast on failure
          try {
            const refreshed = await apiFetch('user-info', { method: 'GET' });
            setUser(refreshed);
          } catch (err) {
            if (isUnauthorized(err)) navigate('/login');
            // Optional inline message:
            setError('Profile saved, but we could not refresh your session data.');
          }
        }

        navigate('/dashboard');
      } catch (err) {
        if (isUnauthorized(err)) {
          navigate('/login');
          return;
        }
        // Don’t duplicate centralized toasts
        setError('Unable to save your profile right now.');
      } finally {
        setLoading(false);
      }
    },
    [avatarFile, navigate, profile, sendAvatarUpdate, setUser, validate]
  );

  const handleDeleteAccount = useCallback(async () => {
    if (!window.confirm('Are you sure you want to delete your account? This action cannot be undone.')) return;

    setError('');
    try {
      await apiFetch(`account/${user.id}`, { method: 'DELETE' });
      setUser(null);
      navigate('/');
    } catch (err) {
      if (isUnauthorized(err)) {
        navigate('/login');
        return;
      }
      // Centralized toasts handle server errors; inline message can still be helpful
      setError('Failed to delete account.');
    }
  }, [navigate, setUser, user?.id]);

  return {
    // state
    authLoading,
    loading,
    profile,
    errors,
    avatarPreview,
    fileInputRef,
    error,

    // handlers
    handleChange,
    handleAvatarChange,
    handleSubmit,
    handleDeleteAccount,
  };
}