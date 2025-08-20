import React, { useContext, useState } from 'react';
import PropTypes from 'prop-types';
import './FeedItem.css';
import CommentSection from './CommentSection';
import { FaHeart, FaRegHeart, FaComment, FaShare, FaTrash } from 'react-icons/fa';
import { motion, AnimatePresence } from 'framer-motion';
import ImageWithFallback from '../../utils/ImageWithFallback';
import { AuthContext } from '../../context/AuthContext';

function FeedItem({
  item,
  toggleLike,
  handleToggleComments,
  visibleComments,
  onDelete,
  showLikeButton = true // default to true if not passed
}) {
  const { user } = useContext(AuthContext);

  const {
    id,
    authorId,
    authorName,
    authorAvatarUrl,
    content,
    imageUrl,
    videoUrl,        // URL for the video
    videoThumbnailUrl,  // URL for the preview image (if available)
    timestamp,
    likesCount,
    commentsCount,
    sharesCount,
    likedByCurrentUser,
  } = item;

  const formattedTime = new Date(timestamp).toLocaleString();

  const [visibleCommentsCount, setVisibleCommentsCount] = useState(3);
  const [showBurst, setShowBurst] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const isAuthor = authorId === user?.id;
  const displayAvatarUrl = isAuthor && user?.avatarUrl ? user.avatarUrl : authorAvatarUrl;
  const displayAuthorName =
    isAuthor && user?.firstName && user?.lastName
      ? `${user.firstName} ${user.lastName}`
      : authorName;

  const handleLikeClick = () => {
    toggleLike(id, likedByCurrentUser);
    if (!likedByCurrentUser) {
      setShowBurst(true);
      setTimeout(() => setShowBurst(false), 1000);
    }
  };

  const handleDeleteClick = async () => {
    setIsDeleting(true);
    try {
      await onDelete(id);
      setIsDeleting(false);
    } catch (error) {
      console.error('Delete operation failed:', error);
      setDeleteError('Failed to delete the post.');
      setIsDeleting(false);
    }
  };

  // Determine the video MIME type based on the file extension.
  const getVideoMimeType = (url) => {
    if (url.endsWith('.mov')) {
      return 'video/quicktime';
    }
    return 'video/mp4';
  };

  return (
    <motion.div
      className="feed-item card"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
    >
      {/* Header */}
      <div className="feed-item-header">
        <ImageWithFallback
          src={displayAvatarUrl}
          fallbackSrc="/default-avatar.jpg"
          alt={`${displayAuthorName}'s avatar`}
          className="avatar"
        />
        <div className="author-info">
          <h4>{displayAuthorName}</h4>
          {/* <p>{formattedTime}</p> */}
        </div>
      </div>

      {/* Content */}
      <div className="feed-item-content">
        <p>{content}</p>
        {imageUrl && (
          <ImageWithFallback
            src={imageUrl}
            fallbackSrc="/helmetrobo.jpg"
            alt="Post visual content"
            className="post-image"
            loading="lazy"
          />
        )}
        {videoUrl && (
          <video
            controls
            className="post-video"
            poster={videoThumbnailUrl || '/default-video-preview.jpg'}
          >
            <source src={videoUrl} type={getVideoMimeType(videoUrl)} />
            Your browser does not support the video tag.
          </video>
        )}
      </div>

      {/* Actions */}
      <div className="feed-item-actions">
        {showLikeButton && (
          <>
            <motion.button
              className={`action-button like-button ${
                likedByCurrentUser ? 'liked' : ''
              }`}
              onClick={handleLikeClick}
              aria-label={likedByCurrentUser ? 'Unlike this post' : 'Like this post'}
              data-tooltip={likedByCurrentUser ? 'Unlike' : 'Like'}
              whileTap={{ scale: 0.9 }}
              initial={false}
              animate={{
                scale: likedByCurrentUser ? [1, 1.3, 1] : 1,
                color: likedByCurrentUser ? '#e0245e' : 'var(--color-text-secondary)',
              }}
              transition={{ type: 'spring', stiffness: 300, damping: 10 }}
            >
              {likedByCurrentUser ? <FaHeart /> : <FaRegHeart />} <span>{likesCount}</span>
            </motion.button>
            <AnimatePresence>
              {showBurst && (
                <motion.div
                  className="burst-container"
                  initial={{ opacity: 1, scale: 0 }}
                  animate={{ opacity: 0, scale: 2 }}
                  exit={{ opacity: 0, scale: 2 }}
                  transition={{ duration: 1 }}
                >
                  <FaHeart className="burst-heart" />
                  <FaHeart className="burst-heart" />
                  <FaHeart className="burst-heart" />
                </motion.div>
              )}
            </AnimatePresence>
          </>
        )}
        <motion.button
          className="action-button comment-button"
          onClick={() => handleToggleComments(id)}
          aria-label="Toggle comments"
          data-tooltip="Comment"
          whileTap={{ scale: 0.9 }}
        >
          <FaComment /> <span>{commentsCount}</span>
        </motion.button>
        <motion.button
          className="action-button share-button"
          onClick={() => {
            if (navigator.share) {
              navigator
                .share({
                  title: 'Check out this post!',
                  text: content,
                  url: window.location.href,
                })
                .catch((error) => console.error('Error sharing:', error));
            } else {
              alert('Share functionality is not supported in your browser.');
            }
          }}
          aria-label="Share this post"
          data-tooltip="Share"
          whileTap={{ scale: 0.9 }}
        >
          <FaShare /> <span>{sharesCount}</span>
        </motion.button>
        {isAuthor && (
          <motion.button
            className="action-button delete-button"
            onClick={handleDeleteClick}
            aria-label="Delete this post"
            data-tooltip="Delete"
            whileTap={{ scale: 0.9 }}
            disabled={isDeleting}
          >
            {isDeleting ? 'Deleting...' : <FaTrash />}
          </motion.button>
        )}
      </div>
      {deleteError && <p className="error-message">{deleteError}</p>}
      {visibleComments[id] && (
        <CommentSection
          feedItemId={id}
          visibleCommentsCount={visibleCommentsCount}
          setVisibleCommentsCount={setVisibleCommentsCount}
        />
      )}
    </motion.div>
  );
}

FeedItem.propTypes = {
  item: PropTypes.shape({
    id: PropTypes.number.isRequired,
    authorId: PropTypes.number.isRequired,
    authorName: PropTypes.string.isRequired,
    authorAvatarUrl: PropTypes.string,
    content: PropTypes.string.isRequired,
    imageUrl: PropTypes.string,
    videoUrl: PropTypes.string,
    videoThumbnailUrl: PropTypes.string, // New prop for preview image
    timestamp: PropTypes.string.isRequired,
    likesCount: PropTypes.number.isRequired,
    commentsCount: PropTypes.number.isRequired,
    sharesCount: PropTypes.number.isRequired,
    likedByCurrentUser: PropTypes.bool.isRequired,
  }).isRequired,
  toggleLike: PropTypes.func.isRequired,
  handleToggleComments: PropTypes.func.isRequired,
  visibleComments: PropTypes.object.isRequired,
  onDelete: PropTypes.func.isRequired,
  showLikeButton: PropTypes.bool,
};

export default FeedItem;
