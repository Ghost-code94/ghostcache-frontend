// src/components/topbar/parts/NotificationsPopup.jsx
import React from 'react';
import {
  FaBell,
  FaCommentDots,
  FaEnvelopeOpenText,
  FaLink,
  FaUserPlus,
} from 'react-icons/fa';

function parseTs(value) {
  if (!value) return null;
  const d = new Date(value);
  if (!Number.isNaN(d.getTime())) return d;
  return null;
}

function relativeTime(ts) {
  const d = parseTs(ts);
  if (!d) return 'Just now';
  const sec = Math.max(1, Math.floor((Date.now() - d.getTime()) / 1000));
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day}d ago`;
  return d.toLocaleDateString();
}

function inferKind(n = {}) {
  const text = `${n?.title || ''} ${n?.message || ''}`.toLowerCase();
  if (text.includes('comment')) return 'comment';
  if (text.includes('message')) return 'message';
  if (text.includes('connection')) return 'connection';
  return 'general';
}

function iconForKind(kind) {
  switch (kind) {
    case 'comment':
      return <FaCommentDots />;
    case 'message':
      return <FaEnvelopeOpenText />;
    case 'connection':
      return <FaUserPlus />;
    default:
      return <FaBell />;
  }
}

export default function NotificationsPopup({
  innerRef,
  notifications,
  onClose,
  onMarkRead,
  onMarkAll,
  onOpenNotification,
}) {
  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="gc-topbar__popup" ref={innerRef}>
      <div className="gc-topbar__overlay" onClick={onClose} aria-hidden="true" />
      <div
        className="gc-topbar__popupCard gc-topbar__notifPopup"
        role="dialog"
        aria-modal="true"
        aria-labelledby="notifications-title"
      >
        <button className="gc-topbar__close" onClick={onClose} aria-label="Close notifications" type="button">
          &times;
        </button>

        <div className="gc-topbar__notifHeader">
          <h2 id="notifications-title" className="gc-topbar__popupTitle">Notifications</h2>
          <div className="gc-topbar__notifStats">
            <span className="gc-topbar__notifCount">{notifications.length} total</span>
            {unreadCount > 0 && (
              <span className="gc-topbar__notifUnread">{unreadCount} unread</span>
            )}
          </div>
        </div>

        <ul className="gc-topbar__notifList">
          {notifications.length === 0 && <li className="gc-topbar__notifEmpty">No notifications</li>}
          {notifications.map((n) => (
            <li
              key={n.id}
              className={`gc-topbar__notifItem ${n.read ? 'is-read' : 'is-unread'} kind-${inferKind(n)}`}
            >
              <div className="gc-topbar__notifIcon" aria-hidden="true">{iconForKind(inferKind(n))}</div>
              <div className="gc-topbar__notifContent">
                <div className="gc-topbar__notifRow">
                  <h3 className="gc-topbar__notifTitle">{n.title || 'Activity update'}</h3>
                  {!n.read && <span className="gc-topbar__notifDot" aria-label="Unread notification" />}
                </div>
                <p className="gc-topbar__notifMsg">{n.message || 'You have a new update.'}</p>
                <div className="gc-topbar__notifMeta">
                  <span className="gc-topbar__timestamp">{relativeTime(n.timestamp)}</span>
                  <button
                    onClick={() => onOpenNotification?.(n)}
                    aria-label="Open notification details"
                    className="gc-topbar__notifReadBtn"
                    type="button"
                  >
                    Open
                  </button>
                  {!n.read && (
                    <button
                      onClick={() => onMarkRead(n.id)}
                      aria-label="Mark notification as read"
                      className="gc-topbar__notifReadBtn"
                      type="button"
                    >
                      <FaLink aria-hidden="true" /> Mark Read
                    </button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>

        {notifications.length > 0 && (
          <div className="gc-topbar__notifActions">
            <button
              className="gc-topbar__markAll"
              onClick={onMarkAll}
              aria-label="Mark all notifications as read"
              type="button"
            >
              Mark All as Read
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
