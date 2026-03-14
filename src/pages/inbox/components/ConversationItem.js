import React from 'react';
import AiAvatar from './AiAvatar';

export default function ConversationItem({
  group,
  offset,
  onSelect,
  onDeleteClick,
  canDelete = true,
  onTouchStart,
  onTouchMove,
  onTouchEnd,
}) {
  const last = group.messages[group.messages.length - 1];
  const lastContent =
    last?.content?.length > 50 ? `${last.content.substring(0, 50)}...` : last?.content || '';

  return (
    <div
      className="message-group animate__animated animate__fadeIn"
      onClick={onSelect}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      style={{ transform: `translateX(-${offset}px)` }}
    >
      <div className="group-header">
        {group.isAi ? (
          <AiAvatar className="avatar-img" />
        ) : (
          <img className="avatar-img" src={group.avatarUrl || '/default-avatar.jpg'} alt="avatar" />
        )}
        <div className="group-details">
          <h3>{group.username}</h3>
          <p className="last-message">{lastContent}</p>
        </div>
        <div className="group-date-actions">
          <div className="message-date">
            {last?.timestamp ? new Date(last.timestamp).toLocaleString() : ''}
          </div>
          {canDelete && (
            <button className="delete-button" onClick={onDeleteClick} title="Delete conversation">
              &#x2026;
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
