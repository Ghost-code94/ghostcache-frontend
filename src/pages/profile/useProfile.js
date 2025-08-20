import { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { apiFetch } from '../../utils/api';

export function useProfile() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [profileData, setProfileData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]   = useState('');
  const [isNavigating, setIsNavigating] = useState(false);

  useEffect(() => {
    const fetchProfile = async () => {
      if (!id) {
        setError('No user ID provided.');
        setLoading(false);
        return;
      }
      setLoading(true);
      setError('');
      try {
        const data = await apiFetch(`users/${id}`);
        setProfileData(data);
      } catch (err) {
        if (err.status === 401) navigate('/login');
        else if (err.status === 404) setError('User not found.');
        else setError(err.message || 'Failed to fetch profile data.');
      } finally {
        setLoading(false);
      }
    };
    fetchProfile();
  }, [id, navigate]);

  const handleViewFeed = useCallback(() => {
    if (isNavigating) return;
    setIsNavigating(true);
    navigate(`/shared-feed/${id}`);
  }, [isNavigating, navigate, id]);

  const goBackToInbox = useCallback(() => {
    navigate('/inbox');
  }, [navigate]);

  return {
    // data
    profileData,
    loading,
    error,

    // ui
    isNavigating,

    // handlers
    handleViewFeed,
    goBackToInbox,
  };
}
