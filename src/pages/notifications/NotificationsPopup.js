// src/pages/notifications/NotificationsPopup.js
import React from 'react';

export default function NotificationsPopup({ notifications = [], setNotifications, onClose }) {
  return (
    <div className="notifications-popup" role="dialog" aria-modal="true" aria-labelledby="notifications-title">
      <div
        className="popup-overlay"
        onClick={onClose}
        aria-label="Close Notifications Popup"
      />
      <div className="popup-content" tabIndex="-1">
        <button
          className="close-popup tooltip"
          onClick={onClose}
          aria-label="Close Notifications Popup"
          data-tooltip="Close"
        >
          &times;
        </button>

        <h2 id="notifications-title">Notifications</h2>

        <ul className="notifications-list">
          {notifications.length === 0 ? (
            <li>No notifications.</li>
          ) : (
            notifications.map((n, index) => (
              <li key={index} className={n.read ? '' : 'unread'}>
                <span>{n.message}</span>
                <span className="notification-timestamp">
                  {new Date(n.timestamp).toLocaleString()}
                </span>
                {!n.read && (
                  <button
                    onClick={() =>
                      setNotifications((prev) =>
                        prev.map((x, i) => (i === index ? { ...x, read: true } : x))
                      )
                    }
                    aria-label="Mark as read"
                  >
                    Mark as read
                  </button>
                )}
              </li>
            ))
          )}
        </ul>

        {notifications.length > 0 && (
          <button
            onClick={() => setNotifications((prev) => prev.map((x) => ({ ...x, read: true })))}
            className="mark-all-read-button tooltip"
            aria-label="Mark all as read"
            data-tooltip="Mark all as read"
          >
            Mark all as read
          </button>
        )}
      </div>
    </div>
  );
}
