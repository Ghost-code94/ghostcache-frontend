// src/components/topbar/parts/NotificationBell.jsx
import React from 'react';
import { FaBell } from 'react-icons/fa';

export default function NotificationBell({ unreadCount, onClick }) {
  const hasUnread = unreadCount > 0;
  const displayCount = unreadCount > 99 ? '99+' : unreadCount;

  return (
    <button
      type="button"
      className={`gc-topbar__notifBtn notification-icon ${hasUnread ? 'gc-topbar__notifBtn--unread' : ''}`}
      onClick={onClick}
      aria-label={hasUnread ? `View notifications, ${unreadCount} unread` : 'View notifications'}
    >
      <FaBell className="gc-topbar__notifIcon" />
      {hasUnread && <span className="gc-topbar__notifPing" aria-hidden="true" />}
      {hasUnread && <span className="gc-topbar__badge">{displayCount}</span>}
    </button>
  );
}
