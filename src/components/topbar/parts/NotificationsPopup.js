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
    <div className="gc-topbar__notifOverlay" ref={innerRef}>
      <div className="gc-topbar__notifBackdrop" onClick={onClose} aria-hidden="true" />

      <div
        className="gc-topbar__notifPanel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="notifications-title"
      >
        <button
          className="gc-topbar__notifClose"
          onClick={onClose}
          aria-label="Close notifications"
          type="button"
        >
          &times;
        </button>

        <h2 id="notifications-title" className="gc-topbar__notifTitle">
          Notifications
        </h2>

        <ul className="gc-topbar__notifList">
          {notifications.length === 0 && <li className="gc-topbar__notifEmpty">No notifications</li>}

          {notifications.map((n) => (
            <li
              key={n.id}
              className={`gc-topbar__notifItem ${n.read ? 'is-read' : 'is-unread'}`}
            >
              <p className="gc-topbar__notifMsg">{n.message}</p>

              <span className="gc-topbar__notifTime">
                {new Date(n.timestamp).toLocaleString()}
              </span>

              {!n.read && (
                <button
                  onClick={() => onMarkRead(n.id)}
                  aria-label="Mark notification as read"
                  className="gc-topbar__notifMarkRead"
                  type="button"
                >
                  Mark as Read
                </button>
              )}
            </li>
          ))}
        </ul>

        {notifications.length > 0 && (
          <button
            className="gc-topbar__notifMarkAll"
            onClick={onMarkAll}
            aria-label="Mark all notifications as read"
            type="button"
          >
            Mark All as Read
          </button>
        )}
      </div>
    </div>
  );
}
