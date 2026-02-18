import React from 'react';
import styles from '../AcceptedConnections.module.css';
import ConnectionItem from './ConnectionItem';

export default function ConnectionsList({
  connections,
  cacheBustValues,
  onViewProfile,
  onOpenSendMessage,
  onRemoveConnection,
}) {
  return (
    <ul className={styles.connectionsList}>
      {connections.map((user) => (
        <ConnectionItem
          key={user.id}
          user={user}
          cacheBustValues={cacheBustValues}
          onViewProfile={() => onViewProfile(user.id)}
          onOpenSendMessage={() => onOpenSendMessage(user)}
          onRemoveConnection={() => onRemoveConnection(user.id)}
        />
      ))}
    </ul>
  );
}
