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
    <header className={`gc-topbar ${s.menuActive ? 'is-menu-active' : ''}`}>
      {/* Left */}
      <div className="gc-topbar__left">
        <div className="gc-topbar__logo">
          <Logo />
        </div>
        <div className="gc-topbar__status">
          <ConnectionStatusBadge status={connectionStatus} />
        </div>
      </div>

      {/* Right */}
      <div className="gc-topbar__right">
        <div className={`gc-topbar__item ${s.menuActive ? 'is-hidden-mobile' : ''}`}>
          <ThemeToggle
            icon={s.themeToggleIcon}
            onToggle={s.toggleTheme}
            hiddenOnMobile={s.menuActive}
          />
        </div>

        <div className={`gc-topbar__item ${s.menuActive ? 'is-hidden-mobile' : ''}`}>
          <SearchForm
            value={s.searchQuery}
            onChange={s.handleSearchChange}
            onSubmit={s.handleSearchSubmit}
            className={s.menuActive ? 'is-hidden-mobile' : ''}
          />
        </div>

        <div className="gc-topbar__item">
          <NotificationBell unreadCount={s.unreadCount} onClick={s.toggleNotifications} />
        </div>

        <div className="gc-topbar__item">
          <AvatarMenu
            user={s.user}
            open={s.avatarMenuOpen}
            setOpen={s.setAvatarMenuOpen}
            onUploadStory={() => s.handleButtonClick(s.handleUploadStory)}
            onEditProfile={() => s.handleButtonClick(s.handleEditProfile)}
            avatarRef={s.avatarRef}
          />
        </div>

        {/* Hamburger */}
        <button
          className="gc-topbar__hamburger"
          onClick={s.toggleMenu}
          aria-label="Toggle navigation menu"
          aria-expanded={s.menuActive}
          type="button"
          onKeyDown={(e) => e.key === 'Enter' && s.toggleMenu()}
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
  onSearchUsers: PropTypes.func,
  connectionStatus: PropTypes.oneOf(['connected', 'pending', 'disconnected']).isRequired,
};

export default TopBar;
