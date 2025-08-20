import React from 'react';
import UserListItem from './UserListItem';

export default function UserList({
  users, connections,
  onUserClick, onViewClick, onConnectClick, onMessageClick
}) {
  return (
    <ul className="user-list">
      {users.map((u) => (
        <UserListItem
          key={u.id}
          user={u}
          status={connections[u.id]}
          onUserClick={() => onUserClick(u)}
          onViewClick={() => onViewClick(u)}
          onConnectClick={() => onConnectClick(u)}
          onMessageClick={() => onMessageClick(u)}
        />
      ))}
    </ul>
  );
}
