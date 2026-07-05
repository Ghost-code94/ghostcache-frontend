import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { apiFetch } from '../../utils/api';
import { extractFeedItems } from '../../utils/feedResponse';

export function useUserFeed() {
  const { id } = useParams();
  const [feedItems, setFeedItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      if (!id) {
        setError('No user ID provided.');
        setLoading(false);
        return;
      }

      setLoading(true);
      setError('');

      try {
        const data = await apiFetch(`feed/${id}`, { cache: 'no-store' });
        setFeedItems(extractFeedItems(data));
      } catch (err) {
        if (err.status === 401) {
          window.location.href = '/login';
        } else if (err.status === 404) {
          setError('Feed not found.');
        } else {
          const msg = err.message || 'Failed to fetch feed.';
          setError(msg);
        }
      } finally {
        setLoading(false);
      }
    })();
  }, [id]);

  return { feedItems, loading, error };
}
