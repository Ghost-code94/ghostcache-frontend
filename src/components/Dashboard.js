// src/pages/Dashboard.js
import React, { useContext, useEffect, useState, useCallback } from 'react';
import './Dashboard.css';
import { useNavigate } from 'react-router-dom';

// Contexts
import { WebSocketContext } from '../context/WebSocketContext';
import { AuthContext } from '../context/AuthContext';

// Utils
import { getAcceptedConnectionsCached } from '../utils/acceptedConnectionsCache';

// Hooks
import { useFilePicker } from '../hooks/useFilePicker';
import { useFeedActions } from '../hooks/useFeedActions';

// Features / panels
import StoryModal from '../pages/stories/StoryModal';
import FeedTabPanel from '../pages/feed/FeedTabPanel';
import LiveFeedTabPanel from '../pages/feed/LiveFeedTabPanel'; // used as "Shared Feed"
import MindMapTabPanel from '../pages/mindmap/MindMapTabPanel';

function Dashboard() {
  const navigate = useNavigate();

  // WebSocket context (safe defaults)
  const {
    notifications = [],
    setNotifications,
    feedItems = [],
    setFeedItems,
    liveFeedItems = [],
    setLiveFeedItems,
    currentUserId,
    setCurrentUserId,
    cacheBustValues,
  } = useContext(WebSocketContext);

  // Auth
  const { user, loading } = useContext(AuthContext);

  // UI state
  const [showNotificationsPopup, setShowNotificationsPopup] = useState(false);

  // Tabs — default to Mind Map first
  const [activeTab, setActiveTab] = useState('mind-map');
  const handleTabChange = useCallback((nextTab) => {
    setActiveTab(nextTab);
  }, []);

  // Feed state
  const [newPostContent, setNewPostContent] = useState('');
  const [isPosting, setIsPosting] = useState(false);
  const [postProgress, setPostProgress] = useState(0);
  const [postPhase, setPostPhase] = useState('');

  // Media state
  const [newPostImageFile, setNewPostImageFile] = useState(null);
  const [newPostImagePreview, setNewPostImagePreview] = useState(null);
  const [newPostVideoFile, setNewPostVideoFile] = useState(null);
  const [newPostVideoPreview, setNewPostVideoPreview] = useState(null);

  // Comments & messages
  const [visibleComments, setVisibleComments] = useState({});
  const [successMessage, setSuccessMessage] = useState('');
  const [error, setError] = useState(null);

  // MindMap connections
  const [connectedUsers, setConnectedUsers] = useState([]);

  // Stories modal
  const [showStoryModal, setShowStoryModal] = useState(false);
  const [storyUserId, setStoryUserId] = useState(null);

  // Ensure user ID is set
  useEffect(() => {
    if (loading) return;
    if (!user) {
      navigate('/login');
      return;
    }
    if (user.id === undefined || user.id === null) {
      console.error('User ID is undefined or null:', user);
      setCurrentUserId(null);
      return;
    }
    const uid = Number(user.id);
    if (Number.isNaN(uid)) {
      console.error('Invalid user ID format:', user.id);
      setCurrentUserId(null);
    } else {
      setCurrentUserId(uid);
    }
  }, [user, loading, navigate, setCurrentUserId]);

  // Fetch ACCEPTED connections
  useEffect(() => {
    if (!user || !user.id) return;
    let ignore = false;
    (async () => {
      try {
        const data = { acceptedConnections: await getAcceptedConnectionsCached() };
        if (ignore) return;
        if (Array.isArray(data.acceptedConnections)) {
          const formatted = data.acceptedConnections.map((conn) => ({
            id: conn.id,
            name: conn.name,
            avatarUrl: conn.avatarUrl,
          }));
          setConnectedUsers(formatted);
        } else {
          console.warn('No acceptedConnections array found in response', data);
          setConnectedUsers([]);
        }
      } catch (err) {
        if (!ignore) {
          console.error('Failed to load accepted connections:', err);
          setConnectedUsers([]);
        }
      }
    })();
    return () => {
      ignore = true;
    };
  }, [user]);

  // Central user for MindMap (must exist before building mindMapProps)
  const centralUser = {
    id: currentUserId || 1,
    name: user && user.firstName ? `${user.firstName} ${user.lastName || ''}` : 'Me',
    avatarUrl: user?.avatarUrl,
  };

  // View a Story (must exist before mindMapProps)
  const handleViewStory = useCallback((uid) => {
    setStoryUserId(uid);
    setShowStoryModal(true);
  }, []);

  // File picker (must exist before feedProps)
  const { handleFileChange, handleRemoveFile } = useFilePicker({
    newPostImagePreview,
    newPostVideoPreview,
    setNewPostImageFile,
    setNewPostImagePreview,
    setNewPostVideoFile,
    setNewPostVideoPreview,
  });

  // Feed actions (must exist before feedProps/liveFeedProps)
  const { handlePostFeedItem, toggleLike, handleDelete } = useFeedActions({
    newPostContent,
    newPostImageFile,
    newPostVideoFile,
    setFeedItems,
    setIsPosting,
    setSuccessMessage,
    setError,
    setNewPostContent,
    setNewPostImageFile,
    setNewPostImagePreview,
    setNewPostVideoFile,
    setNewPostVideoPreview,
    user,
    setLiveFeedItems,
    setPostProgress,
    setPostPhase,
  });

  // Comment toggling (must exist before feedProps/liveFeedProps)
  const handleToggleComments = useCallback((feedItemId) => {
    setVisibleComments((prev) => ({ ...prev, [feedItemId]: !prev[feedItemId] }));
  }, []);

  // Escape closes notifications
  useEffect(() => {
    const handleEsc = (e) => {
      if (e.key === 'Escape') setShowNotificationsPopup(false);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, []);

  // --- prop bundles (defined AFTER everything they reference) ---
  const feedProps = {
    feedItems,
    setFeedItems,
    newPostContent,
    setNewPostContent,
    newPostImageFile,
    newPostImagePreview,
    newPostVideoPreview,
    isPosting,
    postProgress,
    postPhase,
    handleFileChange,
    handleRemoveFile,
    handlePostFeedItem,
    error,
    successMessage,
    toggleLike,
    handleToggleComments,
    visibleComments,
    currentUserId,
    handleDelete,
    cacheBustValues,
  };

  const liveFeedProps = {
    liveFeedItems,
    toggleLike,
    handleToggleComments,
    visibleComments,
    currentUserId,
    handleDelete,
    cacheBustValues,
  };

  const mindMapProps = {
    centralUser,
    connectedUsers,
    onViewStory: handleViewStory,
  };
  // --------------------------------------------------------------

  return (
    <div className="dashboard-page">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <div className="dashboard-container">
        <div className="main-content" id="main-content" tabIndex="-1">
          {/* Tabs */}
          <div className="top-tabs-container">
            <div className="feeds-tabs" role="tablist" aria-label="Main Tabs">
              {/* 1) Mind Map (first) */}
              <button
                className={`tab-button ${activeTab === 'mind-map' ? 'active' : ''}`}
                onClick={() => handleTabChange('mind-map')}
                aria-selected={activeTab === 'mind-map'}
                role="tab"
                id="tab-mind-map"
                aria-controls="mind-map"
              >
                Mind Map
              </button>

              {/* 2) Shared Feed (second) — uses LiveFeedTabPanel UI */}
              <button
                className={`tab-button ${activeTab === 'shared-feed' ? 'active' : ''}`}
                onClick={() => handleTabChange('shared-feed')}
                aria-selected={activeTab === 'shared-feed'}
                role="tab"
                id="shared-feed"
                aria-controls="shared-feed"
              >
                Shared Feed
              </button>

              {/* 3) Feed (third) */}
              <button
                className={`tab-button ${activeTab === 'feed' ? 'active' : ''}`}
                onClick={() => handleTabChange('feed')}
                aria-selected={activeTab === 'feed'}
                role="tab"
                id="tab-feed"
                aria-controls="feed"
              >
                Feed
              </button>

            </div>
          </div>

          {/* Tab content */}
          <div className="feeds-container">
            {activeTab === 'mind-map' && <MindMapTabPanel {...mindMapProps} />}
            {activeTab === 'shared-feed' && <LiveFeedTabPanel {...liveFeedProps} />}
            {activeTab === 'feed' && <FeedTabPanel {...feedProps} />}

          </div>
        </div>

        {/* Story modal */}
        {showStoryModal && <StoryModal storyUserId={storyUserId} onClose={() => setShowStoryModal(false)} />}
      </div>
    </div>
  );
}

export default Dashboard;
