// src/components/topbar/useTopBar.js
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { WebSocketContext } from '../../context/WebSocketContext';
import { AuthContext } from '../../context/AuthContext';
import { ThemeContext } from '../../context/ThemeContext';
import {
  clearCompletedAgentJobs,
  deleteAgentJob,
  getAgentJobs,
  markAgentJobViewed,
  markAllCompletedJobsViewed,
  subscribeAgentJobs,
  upsertAgentJob,
} from '../../features/askAi/jobCenterStore';
import { apiFetch } from '../../utils/api';
import { notify } from '../../ui/toast';

export default function useTopBar(onSearchUsers) {
  const navigate = useNavigate();
  const { user, logout } = useContext(AuthContext);
  const { theme, toggleTheme } = useContext(ThemeContext);
  const { notifications: rawNotifications, setNotifications } = useContext(WebSocketContext);

  const [menuActive, setMenuActive] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [notificationsActive, setNotificationsActive] = useState(false);
  const [agentResponsesActive, setAgentResponsesActive] = useState(false);
  const [avatarMenuOpen, setAvatarMenuOpen] = useState(false);
  const [agentJobs, setAgentJobs] = useState(() => getAgentJobs());

  const avatarRef = useRef(null);
  const notificationsRef = useRef(null);
  const agentResponsesRef = useRef(null);
  const topButtonsRef = useRef(null);

  const isAacNotification = (notification) => {
    const title = String(notification?.title || '').trim();
    const message = String(notification?.message || '').trim();
    return /\baac\s+run\s*#?\d+\b/i.test(`${title} ${message}`);
  };

  const notifications = useMemo(
    () => rawNotifications.filter((notification) => !isAacNotification(notification)),
    [rawNotifications]
  );

  const unreadCount = useMemo(
    () => notifications.filter(n => !n.read).length,
    [notifications]
  );
  const activeAgentRuns = useMemo(
    () => agentJobs.filter((j) => j?.status === 'running'),
    [agentJobs]
  );
  const pendingAgentAlerts = useMemo(
    () => agentJobs.filter((j) => (j?.status === 'completed' || j?.status === 'failed') && !j?.viewed).length,
    [agentJobs]
  );

  const themeToggleIcon = theme === 'light' ? '🌙' : '☀️';

  useEffect(() => {
    rawNotifications.forEach((notification) => {
      const title = String(notification?.title || '').trim();
      const message = String(notification?.message || '').trim();
      const text = `${title} ${message}`;
      const runMatch = text.match(/\baac\s+run\s*#?(\d+)\b/i);
      if (!runMatch?.[1]) return;

      const runId = runMatch[1];
      const normalizedTitle = title.toLowerCase();
      const isFailed = normalizedTitle.includes('failed');
      const timestampValue = Date.parse(String(notification?.timestamp || ''));
      const at = Number.isFinite(timestampValue) ? timestampValue : Date.now();

      upsertAgentJob({
        runId,
        source: 'aac',
        question: title || `AAC run #${runId}`,
        status: isFailed ? 'failed' : 'completed',
        viewed: Boolean(notification?.read),
        response: isFailed ? '' : message,
        error: isFailed ? message || 'AAC run failed' : '',
        completedAt: at,
        updatedAt: at,
        lastEvent: isFailed ? 'thread.error' : 'thread.done',
        lastDetail: message || (isFailed ? 'AAC run failed' : 'AAC run completed'),
      });
    });
  }, [rawNotifications]);

  // Handy navigation helper
  const navigateTo = (path) => () => navigate(path);

  // Outside-click (avatar)
  useEffect(() => {
    function onClickOutside(e) {
      if (avatarMenuOpen && avatarRef.current && !avatarRef.current.contains(e.target)) {
        setAvatarMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [avatarMenuOpen]);

  useEffect(() => {
    function onResize() {
      if (window.innerWidth > 768) setMenuActive(false);
    }
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => subscribeAgentJobs(setAgentJobs), []);
  

  // Outside-click (notifications)
  useEffect(() => {
    function onClickOutside(e) {
      const bell = e.target.closest('.notification-icon');
      if (notificationsRef.current && !notificationsRef.current.contains(e.target) && !bell) {
        setNotificationsActive(false);
      }
    }
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  // Outside-click (agent responses popup)
  useEffect(() => {
    function onClickOutside(e) {
      const trigger = e.target.closest('.gc-topbar__agentBtn');
      if (agentResponsesRef.current && !agentResponsesRef.current.contains(e.target) && !trigger) {
        setAgentResponsesActive(false);
      }
    }
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  // Outside-click (mobile menu)
  useEffect(() => {
    function handleOutsideClick(e) {
      if (!menuActive) return;

      const menu = topButtonsRef.current;
      const hamburger = e.target.closest('.gc-topbar__hamburger');

      if (menu && !menu.contains(e.target) && !hamburger) {
        setMenuActive(false);
      }
    }

    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [menuActive]);

  // Nav actions
  const handleInbox = navigateTo('/inbox');
  const handleConnections = navigateTo('/accepted-connections');
  const handleConnectionRequests = navigateTo('/connection-requests');
  const handleAiCenter = navigateTo('/inbox?chat=ai');
  const handleResponsesCenter = navigateTo('/agent-responses');
  const handlePayments = navigateTo('/payments');
  const handleUploadStory = navigateTo('/upload-story');
  const handleEditProfile = navigateTo('/user-profile');
  const handleLogout = () => logout();

  // Menu helpers
  const toggleMenu = () => setMenuActive(v => !v);
  const handleButtonClick = (cb) => { cb(); setMenuActive(false); };

  // Search (fallback to in-hook navigation if no prop provided)
  const handleSearchChange = (e) => setSearchQuery(e.target.value);
  const handleSearchSubmit = (e) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    if (onSearchUsers) {
      onSearchUsers(q);
    } else {
      navigate(`/search-results?query=${encodeURIComponent(q)}`);
    }
    setSearchQuery('');
    if (menuActive) setMenuActive(false);
  };

  // Notifications
  const toggleNotifications = () => setNotificationsActive(v => !v);
  const toggleAgentResponses = () => setAgentResponsesActive(v => !v);
  const handleOpenAgentRun = (runId, navigateToResponse = true) => {
    const id = String(runId || '').trim();
    if (!id) return;
    markAgentJobViewed(id);
    if (navigateToResponse) {
      navigate(`/agent-responses/${encodeURIComponent(id)}`);
      setAgentResponsesActive(false);
    }
  };
  const handleDismissAgentRun = (runId) => {
    deleteAgentJob(runId);
  };
  const handleClearCompletedRuns = () => {
    clearCompletedAgentJobs();
  };
  const handleMarkAllAgentViewed = () => {
    markAllCompletedJobsViewed();
  };
  const handleMarkAsRead = async (id) => {
    setNotifications(prev => prev.map(n => (n.id === id ? { ...n, read: true } : n)));
    try {
      await apiFetch(`notifications/${encodeURIComponent(id)}/read`, { method: 'POST' });
    } catch (e) {
      notify.error('notif-mark-read-failed', 'Failed to persist notification read state.');
    }
  };
  const handleMarkAllAsRead = async () => {
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));
    try {
      await apiFetch('notifications/read-all', { method: 'POST' });
    } catch (e) {
      notify.error('notif-mark-all-failed', 'Failed to persist read-all for notifications.');
    }
  };

  const routeForNotification = (notification) => {
    const title = String(notification?.title || '').toLowerCase();
    const message = String(notification?.message || '').toLowerCase();
    const text = `${title} ${message}`;

    const runMatch = text.match(/\brun\s*#?(\d+)\b/i);
    if (runMatch?.[1]) return `/agent-responses/${encodeURIComponent(runMatch[1])}`;

    const isConnectionRequest =
      text.includes('connection request') ||
      text.includes('requested to connect') ||
      text.includes('new connection') ||
      (text.includes('connection') && text.includes('request'));
    if (isConnectionRequest) return '/connection-requests';

    return null;
  };

  const handleOpenNotification = async (notification) => {
    const route = routeForNotification(notification);
    if (route) {
      navigate(route);
      setNotificationsActive(false);
      if (notification?.id && !notification?.read) {
        await handleMarkAsRead(notification.id);
      }
    }
  };

  return {
    // contexts
    user, theme, toggleTheme,
    notifications, setNotifications,

    // state/refs
    menuActive, setMenuActive,
    searchQuery, setSearchQuery,
    notificationsActive, setNotificationsActive,
    agentResponsesActive, setAgentResponsesActive,
    avatarMenuOpen, setAvatarMenuOpen,
    avatarRef, notificationsRef, agentResponsesRef, topButtonsRef,

    // derived
    unreadCount, themeToggleIcon, agentJobs, activeAgentRuns, pendingAgentAlerts,

    // navigation helper
    navigateTo,

    // handlers
    toggleMenu,
    handleButtonClick,
    handleSearchChange,
    handleSearchSubmit,
    toggleNotifications,
    toggleAgentResponses,
    handleMarkAsRead,
    handleMarkAllAsRead,
    handleOpenNotification,
    handleOpenAgentRun,
    handleDismissAgentRun,
    handleClearCompletedRuns,
    handleMarkAllAgentViewed,
    handleInbox,
    handleConnections,
    handleConnectionRequests,
    handleAiCenter,
    handleResponsesCenter,
    handlePayments,
    handleUploadStory,
    handleEditProfile,
    handleLogout,
  };
}
