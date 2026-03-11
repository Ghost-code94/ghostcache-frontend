import React from 'react';
import ConversationItem from './ConversationItem';

export default function ConversationList({
  groups,
  swipeOffsets,
  onSelect,
  onDeleteClick,
  canDeleteGroup,
  onTouchStart,
  onTouchMove,
  onTouchEnd,
}) {
  return (
    <div className="grouped-message-list">
      {groups.map((group) => (
        <ConversationItem
          key={group.userId}
          group={group}
          offset={swipeOffsets[group.userId] || 0}
          onSelect={() => onSelect(group)}
          onDeleteClick={(e) => onDeleteClick(e, group)}
          canDelete={canDeleteGroup ? canDeleteGroup(group) : true}
          onTouchStart={(e) => onTouchStart(e, group.userId)}
          onTouchMove={(e) => onTouchMove(e, group.userId)}
          onTouchEnd={(e) => onTouchEnd(e, group)}
        />
      ))}
    </div>
  );
}
