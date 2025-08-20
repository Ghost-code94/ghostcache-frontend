// src/components/topbar/parts/NotificationsPopup.jsx
import React from 'react';

export default function NotificationsPopup({
  innerRef,
  notifications,
  onClose,
  onMarkRead,
  onMarkAll,
}) {
  return (
    <div className="notifications-popup" ref={innerRef}>
      <div className="popup-overlay" onClick={onClose} aria-hidden="true" />
      <div className="popup-content" role="dialog" aria-modal="true" aria-labelledby="notifications-title">
        <button className="close-popup" onClick={onClose} aria-label="Close notifications">
          &times;
        </button>
        <h2 id="notifications-title">Notifications</h2>
        <ul className="notifications-list">
          {notifications.length === 0 && <li>No notifications</li>}
          {notifications.map((n) => (
            <li key={n.id} className={`notification-item ${n.read ? 'read' : 'unread'}`}>
              <p>{n.message}</p>
              <span className="notification-timestamp">
                {new Date(n.timestamp).toLocaleString()}
              </span>
              {!n.read && (
                <button
                  onClick={() => onMarkRead(n.id)}
                  aria-label="Mark notification as read"
                  className="mark-read-button"
                >
                  Mark as Read
                </button>
              )}
            </li>
          ))}
        </ul>
        {notifications.length > 0 && (
          <button className="mark-all-read-button" onClick={onMarkAll} aria-label="Mark all notifications as read">
            Mark All as Read
          </button>
        )}
      </div>
    </div>
  );
}
