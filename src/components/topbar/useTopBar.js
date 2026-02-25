// src/components/topbar/useTopBar.js
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { WebSocketContext } from '../../context/WebSocketContext';
import { AuthContext } from '../../context/AuthContext';
import { ThemeContext } from '../../context/ThemeContext';

export default function useTopBar(onSearchUsers) {
  const navigate = useNavigate();
  const { user, logout } = useContext(AuthContext);
  const { theme, toggleTheme } = useContext(ThemeContext);
  const { notifications, setNotifications } = useContext(WebSocketContext);

  const [menuActive, setMenuActive] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [notificationsActive, setNotificationsActive] = useState(false);
  const [avatarMenuOpen, setAvatarMenuOpen] = useState(false);

  const avatarRef = useRef(null);
  const notificationsRef = useRef(null);
  const topButtonsRef = useRef(null);

  const unreadCount = useMemo(
    () => notifications.filter(n => !n.read).length,
    [notifications]
  );

  const themeToggleIcon = theme === 'light' ? '🌙' : '☀️';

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
  const handleAiCenter = navigateTo('/openai');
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
  const handleMarkAsRead = (id) => {
    setNotifications(prev => prev.map(n => (n.id === id ? { ...n, read: true } : n)));
  };
  const handleMarkAllAsRead = () => {
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));
  };

  return {
    // contexts
    user, theme, toggleTheme,
    notifications, setNotifications,

    // state/refs
    menuActive, setMenuActive,
    searchQuery, setSearchQuery,
    notificationsActive, setNotificationsActive,
    avatarMenuOpen, setAvatarMenuOpen,
    avatarRef, notificationsRef, topButtonsRef,

    // derived
    unreadCount, themeToggleIcon,

    // navigation helper
    navigateTo,

    // handlers
    toggleMenu,
    handleButtonClick,
    handleSearchChange,
    handleSearchSubmit,
    toggleNotifications,
    handleMarkAsRead,
    handleMarkAllAsRead,
    handleInbox,
    handleConnections,
    handleConnectionRequests,
    handleAiCenter,
    handlePayments,
    handleUploadStory,
    handleEditProfile,
    handleLogout,
  };
}
