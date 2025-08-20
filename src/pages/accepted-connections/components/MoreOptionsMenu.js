import React from 'react';
import styles from '../AcceptedConnections.module.css';

export default function MoreOptionsMenu({ onRemoveConnection }) {
  return (
    <div className={styles.optionsMenu} role="menu" aria-label="Connection Options">
      <button className={styles.optionItem} onClick={onRemoveConnection} aria-label="Remove Connection">
        Remove Connection
      </button>
    </div>
  );
}
