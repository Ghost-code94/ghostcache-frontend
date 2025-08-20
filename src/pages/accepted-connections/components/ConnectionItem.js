import React from 'react';
import styles from '../AcceptedConnections.module.css';
import ImageWithFallback from '../../../utils/ImageWithFallback';
import MoreOptionsMenu from './MoreOptionsMenu';
import { withCacheBust } from '../utils/withCacheBust';

export default function ConnectionItem({
  user,
  cacheBustValues,
  isMenuOpen,
  onViewProfile,
  onOpenSendMessage,
  onToggleMenu,
  onRemoveConnection,
}) {
  const userIdStr = String(user.id);
  const cacheBustValue = cacheBustValues[userIdStr] || '';
  const imageUrl = withCacheBust(user.avatarUrl || '/default-avatar.jpg', cacheBustValue);

  return (
    <li
      className={styles.connectionItem}
      onClick={onViewProfile}
      role="button"
      tabIndex={0}
      onKeyPress={(e) => { if (e.key === 'Enter') onViewProfile(); }}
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
          <p className={styles.connectionEmail}>{user.email}</p>
        </div>
      </div>

      <button
        className={styles.sendMessageButton}
        onClick={(e) => { e.stopPropagation(); onOpenSendMessage(); }}
        aria-label={`Send message to ${user.name}`}
      >
        Send Message
      </button>

      <div className={styles.moreOptionsWrapper}>
        <button
          className={styles.moreOptionsButton}
          onClick={onToggleMenu}
          aria-label="More options"
        >
          &#x2026;
        </button>

        {isMenuOpen && (
          <MoreOptionsMenu
            onRemoveConnection={(e) => {
              e.stopPropagation();
              onRemoveConnection();
            }}
          />
        )}
      </div>
    </li>
  );
}
