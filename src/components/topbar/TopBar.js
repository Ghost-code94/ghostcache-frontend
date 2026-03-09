// src/components/topbar/TopBar.jsx
import React from 'react';
import PropTypes from 'prop-types';
import { FaRobot } from 'react-icons/fa';
import './TopBar.css';

import useTopBar from './useTopBar';
import Logo from './parts/Logo';
import ConnectionStatusBadge from './parts/ConnectionStatusBadge';
import ThemeToggle from './parts/ThemeToggle';
import SearchForm from './parts/SearchForm';
import NotificationBell from './parts/NotificationBell';
import NotificationsPopup from './parts/NotificationsPopup';
import AgentResponsesPopup from './parts/AgentResponsesPopup';
import AvatarMenu from './parts/AvatarMenu';
import MobileMenu from './parts/MobileMenu';

function TopBar({ onSearchUsers, connectionStatus }) {
  const s = useTopBar(onSearchUsers);

  const isMobile = typeof window !== 'undefined' && window.matchMedia('(max-width: 768px)').matches;

  return (
    <header className={`gc-topbar ${s.menuActive ? 'gc-topbar--menuActive' : ''}`}>
      {/* Left */}
      <div className="gc-topbar__left">
        <Logo />
        <div className="gc-topbar__conn">
          <ConnectionStatusBadge status={connectionStatus} />
        </div>
      </div>

      {/* Right */}
      <div className="gc-topbar__right">
        <ThemeToggle
          icon={s.themeToggleIcon}
          onToggle={s.toggleTheme}
          hiddenOnMobile={s.menuActive}
        />

        <SearchForm
          value={s.searchQuery}
          onChange={s.handleSearchChange}
          onSubmit={s.handleSearchSubmit}
          className={s.menuActive ? 'gc-topbar__hideOnMenu' : ''}
        />

        <NotificationBell
          unreadCount={s.unreadCount}
          onClick={s.toggleNotifications}
        />

        <button
          type="button"
          className="gc-topbar__agentBtn"
          aria-label="Open agent responses"
          onClick={s.toggleAgentResponses}
        >
          <FaRobot />
          {(s.pendingAgentAlerts > 0 || s.activeAgentRuns.length > 0) && (
            <span className="gc-topbar__agentBadge">
              {s.pendingAgentAlerts > 0 ? s.pendingAgentAlerts : s.activeAgentRuns.length}
            </span>
          )}
        </button>

        <AvatarMenu
          user={s.user}
          open={s.avatarMenuOpen}
          setOpen={s.setAvatarMenuOpen}
          onUploadStory={() => s.handleButtonClick(s.handleUploadStory)}
          onEditProfile={() => s.handleButtonClick(s.handleEditProfile)}
          avatarRef={s.avatarRef}
        />

        <button
          className="gc-topbar__hamburger"
          onClick={s.toggleMenu}
          aria-label="Toggle navigation menu"
          aria-expanded={s.menuActive}
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Enter' && s.toggleMenu()}
          type="button"
        >
          ☰
        </button>

        <MobileMenu
          innerRef={s.topButtonsRef}
          active={s.menuActive}
          onSearchSubmit={s.handleSearchSubmit}
          searchValue={s.searchQuery}
          onSearchChange={s.handleSearchChange}
          onInbox={() => s.handleButtonClick(s.handleInbox)}
          onConnections={() => s.handleButtonClick(s.handleConnections)}
          onRequests={() => s.handleButtonClick(s.handleConnectionRequests)}
          onAiResponses={() => s.handleButtonClick(s.handleResponsesCenter)}
          onPayments={() => s.handleButtonClick(s.handlePayments)}
          onLogout={() => s.handleButtonClick(s.handleLogout)}
          showSearch={isMobile}
        />

        {s.notificationsActive && (
          <NotificationsPopup
            innerRef={s.notificationsRef}
            notifications={s.notifications}
            onClose={() => s.setNotificationsActive(false)}
            onMarkRead={s.handleMarkAsRead}
            onMarkAll={s.handleMarkAllAsRead}
            onOpenNotification={s.handleOpenNotification}
          />
        )}

        {s.agentResponsesActive && (
          <AgentResponsesPopup
            innerRef={s.agentResponsesRef}
            jobs={s.agentJobs}
            activeCount={s.activeAgentRuns.length}
            pendingCount={s.pendingAgentAlerts}
            onClose={() => s.setAgentResponsesActive(false)}
            onOpenPage={() => {
              s.setAgentResponsesActive(false);
              s.handleResponsesCenter();
            }}
            onOpenAskAi={() => {
              s.setAgentResponsesActive(false);
              s.handleAiCenter();
            }}
            onOpenJob={s.handleOpenAgentRun}
            onDismissJob={s.handleDismissAgentRun}
            onClearCompleted={s.handleClearCompletedRuns}
            onMarkAllViewed={s.handleMarkAllAgentViewed}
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
