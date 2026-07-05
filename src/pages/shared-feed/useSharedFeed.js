import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AuthContext } from '../../context/AuthContext';
import { WebSocketContext } from '../../context/WebSocketContext';
import { apiFetch } from '../../utils/api';
import { extractFeedItems } from '../../utils/feedResponse';
import { toast } from 'react-toastify';
import { buildImageUrl } from './components/buildImageUrl';

export function useSharedFeed() {
  const { userId } = useParams();
  const navigate = useNavigate();
  const { user } = useContext(AuthContext);
  const { cacheBustValues, liveFeedItems, setLiveFeedItems } = useContext(WebSocketContext);

  const [feedItems, setFeedItems] = useState([]);
  const [userInfo, setUserInfo] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [visibleComments, setVisibleComments] = useState({});

  const handleToggleComments = useCallback((id) => {
    setVisibleComments(prev => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const displayName = useMemo(() => {
    if (!userInfo) return '';
    return (
      userInfo.name ||
      `${userInfo.firstName || ''} ${userInfo.lastName || ''}`.trim()
    );
  }, [userInfo]);

  const fetchUserInfo = useCallback(async () => {
    if (!userId) {
      setError('Invalid user ID');
      setLoading(false);
      return;
    }
    try {
      const endpoint = String(user?.id) === userId ? 'user-info' : `accounts/${userId}`;
      const data = await apiFetch(endpoint, { method: 'GET', credentials: 'include' });
      setUserInfo(data);
    } catch (err) {
      setError(err.message);
      if (err.message === 'Unauthorized') navigate('/login');
    }
  }, [user, userId, navigate]);

  const fetchFeedItems = useCallback(async () => {
    try {
      const data = await apiFetch(`shared-feed/${userId}`, {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      });
      setFeedItems(extractFeedItems(data));
    } catch (err) {
      setError(err.message);
      if (err.message === 'Unauthorized') navigate('/login');
    } finally {
      setLoading(false);
    }
  }, [userId, navigate]);

  // Sync live like state into feedItems whenever liveFeedItems updates
  useEffect(() => {
    setFeedItems(prev => prev.map(item => {
      const live = liveFeedItems.find(l => l.id === item.id);
      return live
        ? { ...item, liked: live.liked, likesCount: live.likesCount }
        : item;
    }));
  }, [liveFeedItems]);

  useEffect(() => {
    Promise.all([fetchUserInfo(), fetchFeedItems()]);
  }, [fetchUserInfo, fetchFeedItems]);

  const handleLike = useCallback(async (itemId) => {
    try {
      await apiFetch(`shared-feed/${userId}/like/${itemId}`, {
        method: 'POST',
        credentials: 'include',
      });
      // Update local feed
      setFeedItems(prev => prev.map(i =>
        i.id === itemId
          ? { ...i, likesCount: i.likesCount + 1, liked: true }
          : i
      ));
      // Update live feed context
      setLiveFeedItems(prev => prev.map(i =>
        i.id === itemId
          ? { ...i, likesCount: i.likesCount + 1, liked: true }
          : i
      ));
      toast.success('Liked!');
    } catch (err) {
      toast.error(`Error: ${err.message}`);
    }
  }, [userId, setLiveFeedItems]);

  const handleComment = useCallback((_itemId) => {
    toast.info('Comment feature to implement.');
  }, []);

  const handleDelete = useCallback(async (itemId) => {
    if (!window.confirm('Delete this post?')) return;
    try {
      await apiFetch(`posts/${itemId}`, { method: 'DELETE', credentials: 'include' });
      setFeedItems(prev => prev.filter(i => i.id !== itemId));
      toast.success('Deleted.');
    } catch (err) {
      toast.error(`Error: ${err.message}`);
    }
  }, []);

  return {
    // context bits we pass to children
    cacheBustValues,

    // state
    feedItems,
    userInfo,
    displayName,
    error,
    loading,
    visibleComments,

    // handlers
    handleToggleComments,
    handleLike,
    handleComment,
    handleDelete,

    // helper to keep import surface small in children
    buildImageUrl,
  };
}
