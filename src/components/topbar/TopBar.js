// src/components/topbar/TopBar.jsx
import React from 'react';
import PropTypes from 'prop-types';
import './TopBar.css';

import useTopBar from './useTopBar';
import Logo from './parts/Logo';
import ConnectionStatusBadge from './parts/ConnectionStatusBadge';
import ThemeToggle from './parts/ThemeToggle';
import SearchForm from './parts/SearchForm';
import NotificationBell from './parts/NotificationBell';
import NotificationsPopup from './parts/NotificationsPopup';
import AvatarMenu from './parts/AvatarMenu';
import MobileMenu from './parts/MobileMenu';

function TopBar({ onSearchUsers, connectionStatus }) {
  const s = useTopBar(onSearchUsers);

  return (
    <header className={`top-bar ${s.menuActive ? 'menu-active' : ''}`}>
      {/* Left */}
      <div className="top-bar-left">
        <Logo />
        <ConnectionStatusBadge status={connectionStatus} />
      </div>

      {/* Right */}
      <div className="top-bar-right">
        <ThemeToggle
          icon={s.themeToggleIcon}
          onToggle={s.toggleTheme}
          hiddenOnMobile={s.menuActive}
        />

        <SearchForm
          value={s.searchQuery}
          onChange={s.handleSearchChange}
          onSubmit={s.handleSearchSubmit}
          className={s.menuActive ? 'mobile-hidden' : ''}
        />

        <NotificationBell
          unreadCount={s.unreadCount}
          onClick={s.toggleNotifications}
        />

        <AvatarMenu
          user={s.user}
          open={s.avatarMenuOpen}
          setOpen={s.setAvatarMenuOpen}
          onUploadStory={() => s.handleButtonClick(s.handleUploadStory)}
          onEditProfile={() => s.handleButtonClick(s.handleEditProfile)}
          avatarRef={s.avatarRef}
        />

        {/* Hamburger */}
        <button
          className="hamburger-menu"
          onClick={s.toggleMenu}
          aria-label="Toggle navigation menu"
          aria-expanded={s.menuActive}
          tabIndex={0}
          onKeyPress={(e) => e.key === 'Enter' && s.toggleMenu()}
        >
          ☰
        </button>

        {/* Mobile menu */}
        <MobileMenu
          innerRef={s.topButtonsRef}
          active={s.menuActive}
          onSearchSubmit={s.handleSearchSubmit}
          searchValue={s.searchQuery}
          onSearchChange={s.handleSearchChange}
          onInbox={() => s.handleButtonClick(s.handleInbox)}
          onConnections={() => s.handleButtonClick(s.handleConnections)}
          onRequests={() => s.handleButtonClick(s.handleConnectionRequests)}
          onAi={() => s.handleButtonClick(s.handleAiCenter)}
          onPayments={() => s.handleButtonClick(s.handlePayments)}
          onLogout={() => s.handleButtonClick(s.handleLogout)}
        />

        {s.notificationsActive && (
          <NotificationsPopup
            innerRef={s.notificationsRef}
            notifications={s.notifications}
            onClose={() => s.setNotificationsActive(false)}
            onMarkRead={s.handleMarkAsRead}
            onMarkAll={s.handleMarkAllAsRead}
          />
        )}
      </div>
    </header>
  );
}

TopBar.propTypes = {
  onSearchUsers: PropTypes.func, // ← now optional
  connectionStatus: PropTypes.oneOf(['connected', 'pending', 'disconnected']).isRequired,
};

export default TopBar;
