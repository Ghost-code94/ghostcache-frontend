import React, { useCallback, useState } from 'react';
import styles from '../AcceptedConnections.module.css';
import ImageWithFallback from '../../../utils/ImageWithFallback';
import { withCacheBust } from '../utils/withCacheBust';

export default function ConnectionItem({
  user,
  cacheBustValues,
  onViewProfile,
  onOpenSendMessage,
  onRemoveConnection,
}) {
  const [open, setOpen] = useState(false);

  const userIdStr = String(user.id);
  const cacheBustValue = cacheBustValues[userIdStr] || '';
  const imageUrl = withCacheBust(user.avatarUrl || '/default-avatar.jpg', cacheBustValue);

  const toggle = useCallback(() => setOpen((v) => !v), []);

  return (
    <li className={`${styles.connectionItem} ${open ? styles.connectionItemOpen : ''}`}>
      {/* Collapsible hero header */}
      <button
        type="button"
        className={styles.connectionHeroBtn}
        onClick={toggle}
        aria-expanded={open}
        aria-controls={`conn-actions-${user.id}`}
      >
        <div className={styles.userInfo}>
          <ImageWithFallback
            src={imageUrl}
            fallbackSrc="/default-avatar.jpg"
            alt={`${user.name}'s avatar`}
            className={styles.connectionAvatar}
          />

          <div className={styles.connectionDetails}>
            <h3 className={styles.connectionName}>{user.name}</h3>
          </div>
        </div>

        <span className={`${styles.chev} ${open ? styles.chevOpen : ''}`} aria-hidden="true">
          ▾
        </span>
      </button>

      {/* Expanded actions */}
      <div
        id={`conn-actions-${user.id}`}
        className={`${styles.connectionActionsWrap} ${open ? styles.actionsOpen : ''}`}
      >
        <div className={styles.connectionActions}>
          <button
            type="button"
            className={`${styles.actionBtn} ${styles.actionPrimary}`}
            onClick={(e) => {
              e.stopPropagation();
              onOpenSendMessage();
            }}
            aria-label={`Send message to ${user.name}`}
          >
            ✉️ Message
          </button>

          <button
            type="button"
            className={`${styles.actionBtn} ${styles.actionDanger}`}
            onClick={(e) => {
              e.stopPropagation();
              onRemoveConnection();
            }}
            aria-label={`Remove connection with ${user.name}`}
          >
            🗑️ Remove
          </button>

          <button
            type="button"
            className={`${styles.actionBtn} ${styles.actionSecondary}`}
            onClick={(e) => {
              e.stopPropagation();
              onViewProfile();
            }}
            aria-label={`View profile for ${user.name}`}
          >
            👤 View Profile
          </button>
        </div>
      </div>
    </li>
  );
}
