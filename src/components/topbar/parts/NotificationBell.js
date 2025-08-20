// src/components/topbar/parts/NotificationBell.jsx
import React from 'react';
import { FaBell } from 'react-icons/fa';

export default function NotificationBell({ unreadCount, onClick }) {
  return (
    <div
      className="notification-icon"
      onClick={onClick}
      aria-label="View notifications"
      role="button"
      tabIndex={0}
      onKeyPress={(e) => e.key === 'Enter' && onClick()}
    >
      <FaBell />
      {unreadCount > 0 && <span className="notification-badge">{unreadCount}</span>}
    </div>
  );
}
