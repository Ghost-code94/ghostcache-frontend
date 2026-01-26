import React, { useEffect, useCallback, useContext, useMemo, useState } from 'react';
import { AuthContext } from '../../context/AuthContext';
import { WebSocketContext } from '../../context/WebSocketContext';
import { apiFetch } from '../../utils/api';
import FeedItem from './FeedItem';
import { useInfiniteScroll } from '../../hooks/useInfiniteScroll';

function FeedSection({
  feedItems,
  setFeedItems,
  newPostContent,
  setNewPostContent,
  newPostImagePreview,
  newPostVideoPreview,
  isPosting,
  handleFileChange,
  handleRemoveFile,
  handlePostFeedItem,
  error,
  successMessage,
  toggleLike,
  handleToggleComments,
  visibleComments,
  currentUserId,
  onDelete,
  cacheBustValues
}) {
  const { user } = useContext(AuthContext);
  const { /* other context values if needed */ } = useContext(WebSocketContext);

  const [isFeedLoading, setIsFeedLoading] = useState(false);

  // pagination (match live-feed pattern)
  const [page, setPage] = useState(1);
  const limit = 10; // personal feed can be a bit bigger than live feed; tweak as you like
  const [hasMore, setHasMore] = useState(true);
  const [initialLoaded, setInitialLoaded] = useState(false);

  const buildAvatarUrl = useCallback(
    (item) => {
      const userIdStr = String(item.authorId);
      const cacheBustValue = cacheBustValues?.[userIdStr] || '';

      // your backend uses authorAvatarUrl in the live feed route; keep consistent
      const baseUrl = item.authorAvatarUrl || item.avatarUrl || '/default-avatar.jpg';

      const separator = baseUrl.includes('?') ? '&' : '?';
      return cacheBustValue ? `${baseUrl}${separator}cacheBust=${cacheBustValue}` : baseUrl;
    },
    [cacheBustValues]
  );

  const mergeDedupeById = useCallback((prev, next) => {
    if (!Array.isArray(prev) || prev.length === 0) return next;
    if (!Array.isArray(next) || next.length === 0) return prev;

    const seen = new Set(prev.map((x) => x.id));
    const merged = [...prev];

    for (const item of next) {
      if (!seen.has(item.id)) merged.push(item);
    }

    return merged;
  }, []);

  const fetchFeedItems = useCallback(
    async ({ nextPage = 1, append = false } = {}) => {
      if (!user) return;

      setIsFeedLoading(true);
      try {
        const data = await apiFetch(`feed?page=${nextPage}&limit=${limit}`, {
          credentials: 'include'
        });

        const items = Array.isArray(data) ? data : [];

        // if server returns exactly limit, assume more pages exist
        setHasMore(items.length === limit);

        setFeedItems((prev) => {
          if (!append) return items;
          return mergeDedupeById(prev, items);
        });

        setPage(nextPage);
        setInitialLoaded(true);
      } catch (err) {
        console.error('Error fetching feed items:', err);
        if (!append) setFeedItems([]);
      } finally {
        setIsFeedLoading(false);
      }
    },
    [user, limit, setFeedItems, mergeDedupeById]
  );

  // initial load / user change
  useEffect(() => {
    if (!user) return;

    setPage(1);
    setHasMore(true);
    setInitialLoaded(false);

    fetchFeedItems({ nextPage: 1, append: false });
  }, [user, fetchFeedItems]);

  const loadNextPage = useCallback(() => {
    if (isFeedLoading || !hasMore) return;
    fetchFeedItems({ nextPage: page + 1, append: true });
  }, [isFeedLoading, hasMore, fetchFeedItems, page]);

  const { sentinelRef } = useInfiniteScroll({
    onLoadMore: loadNextPage,
    enabled: initialLoaded && hasMore && !isFeedLoading,
    rootMargin: '600px 0px',
    threshold: 0.01
  });

  const renderedItems = useMemo(() => {
    if (!Array.isArray(feedItems)) return [];
    return feedItems.map((item) => ({
      ...item,
      authorAvatarUrl: buildAvatarUrl(item) // normalize for FeedItem
    }));
  }, [feedItems, buildAvatarUrl]);

  return (
    <div className="feed-section" id="feed" role="tabpanel" aria-labelledby="tab-feed">
      <h2>Feed</h2>

      {/* New Post Form */}
      <div className="new-post">
        <textarea
          id="new-post-content"
          value={newPostContent}
          onChange={(e) => setNewPostContent(e.target.value)}
          placeholder="What's on your mind?"
          className="new-post-textarea"
          aria-label="New post content"
          disabled={isPosting}
          required
        />

        <input
          type="file"
          id="new-post-file"
          accept="image/*, video/*"
          onChange={handleFileChange}
          className="new-post-file-input"
          aria-label="Upload image or video"
          disabled={isPosting}
        />

        {newPostImagePreview && (
          <div className="image-preview">
            <img src={newPostImagePreview} alt="Preview" />
            <button
              onClick={() => handleRemoveFile('image')}
              className="remove-image-button"
              aria-label="Remove image"
            >
              &times;
            </button>
          </div>
        )}

        {newPostVideoPreview && (
          <div className="video-preview">
            <video src={newPostVideoPreview} controls />
            <button
              onClick={() => handleRemoveFile('video')}
              className="remove-video-button"
              aria-label="Remove video"
            >
              &times;
            </button>
          </div>
        )}

        {error && (
          <p className="error-message" role="alert">
            {error}
          </p>
        )}
        {successMessage && <p className="success-message">{successMessage}</p>}

        <button
          onClick={handlePostFeedItem}
          disabled={!newPostContent.trim() || isPosting}
          className="post-button tooltip"
          aria-label="Create a new post"
          data-tooltip="Create a new post"
        >
          {isPosting ? 'Posting...' : 'Post'}
        </button>
      </div>

      {/* Feed Items */}
      <div className="feed-items">
        {isFeedLoading && !initialLoaded ? (
          <p>Loading feed...</p>
        ) : renderedItems.length === 0 ? (
          <p>No feed items to display.</p>
        ) : (
          renderedItems.map((item) => (
            <FeedItem
              key={item.id}
              item={item}
              toggleLike={toggleLike}
              handleToggleComments={handleToggleComments}
              visibleComments={visibleComments}
              currentUserId={currentUserId}
              onDelete={onDelete}
              showLikeButton={false}
            />
          ))
        )}
      </div>

      {/* Footer text */}
      {renderedItems.length > 0 && (
        <div style={{ display: 'flex', justifyContent: 'center', marginTop: 16 }}>
          {hasMore ? (
            <span style={{ color: '#6b7280', fontWeight: 600 }}>
              {isFeedLoading ? 'Loading…' : 'Scroll for more'}
            </span>
          ) : (
            <span style={{ color: '#6b7280', fontWeight: 600 }}>You’re all caught up.</span>
          )}
        </div>
      )}

      {/* Sentinel */}
      <div ref={sentinelRef} aria-hidden="true" style={{ height: 1, width: '100%', marginTop: 1 }} />
    </div>
  );
}

export default FeedSection;
