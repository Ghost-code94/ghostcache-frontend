// src/components/topbar/parts/NotificationBell.jsx
import React from 'react';
import { FaBell } from 'react-icons/fa';

export default function NotificationBell({ unreadCount, onClick }) {
  return (
    <div
      className="gc-topbar__bell"
      onClick={onClick}
      aria-label="View notifications"
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && onClick()}
    >
      <FaBell />
      {unreadCount > 0 && (
        <span className="gc-topbar__badge" aria-label={`${unreadCount} unread notifications`}>
          {unreadCount}
        </span>
      )}
    </div>
  );
}
