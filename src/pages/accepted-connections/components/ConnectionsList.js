import React from 'react';
import styles from '../AcceptedConnections.module.css';
import ConnectionItem from './ConnectionItem';

export default function ConnectionsList({
  connections,
  cacheBustValues,
  menuOpenFor,
  onViewProfile,
  onOpenSendMessage,
  onToggleMenu,
  onRemoveConnection,
}) {
  return (
    <ul className={styles.connectionsList}>
      {connections.map((user) => (
        <ConnectionItem
          key={user.id}
          user={user}
          cacheBustValues={cacheBustValues}
          isMenuOpen={menuOpenFor === user.id}
          onViewProfile={() => onViewProfile(user.id)}
          onOpenSendMessage={() => onOpenSendMessage(user)}
          onToggleMenu={(e) => onToggleMenu(user.id, e)}
          onRemoveConnection={() => onRemoveConnection(user.id)}
        />
      ))}
    </ul>
  );
}
