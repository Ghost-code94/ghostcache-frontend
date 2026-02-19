// src/components/topbar/parts/NotificationBell.jsx
import React from 'react';
import { FaBell } from 'react-icons/fa';

export default function NotificationBell({ unreadCount, onClick }) {
  return (
    <button
      type="button"
      className="gc-topbar__notifBtn"
      onClick={onClick}
      aria-label="View notifications"
    >
      <FaBell />
      {unreadCount > 0 && <span className="gc-topbar__badge">{unreadCount}</span>}
    </button>
  );
}
