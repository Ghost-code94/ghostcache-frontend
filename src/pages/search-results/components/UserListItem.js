import React from 'react';

export default function UserListItem({
  user, status,
  onUserClick, onViewClick, onConnectClick, onMessageClick
}) {
  return (
    <li className="user-item">
      <div
        className="user-info"
        onClick={onUserClick}
        role="button"
        tabIndex={0}
        onKeyPress={(e) => e.key === 'Enter' && onUserClick()}
      >
        <img
          src={user.avatarUrl || '/default-avatar.png'}
          alt={`${user.name}'s avatar`}
          className="avatar"
        />
        <div className="user-details">
          <h2>{user.name}</h2>
          <p>{user.bio}</p>
        </div>
      </div>

      <div className="button-group">
        <button
          className="view-button"
          onClick={onViewClick}
          disabled={status !== 'connected'}
          title={status === 'connected' ? 'View Profile' : 'Connect to view profile'}
        >
          View
        </button>

        {status === 'connected' ? (
          <>
            <button className="connect-button connected" disabled>
              Connected
            </button>
            <button className="message-button" onClick={onMessageClick}>
              Message
            </button>
          </>
        ) : status === 'pending' ? (
          <button className="connect-button pending" disabled>
            Pending
          </button>
        ) : (
          <button className="connect-button" onClick={onConnectClick}>
            Connect
          </button>
        )}
      </div>
    </li>
  );
}
