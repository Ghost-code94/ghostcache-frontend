import React, { useCallback, useEffect, useMemo, useState, useContext } from 'react';
import { AuthContext } from '../../context/AuthContext';
import { WebSocketContext } from '../../context/WebSocketContext';
import { apiFetch } from '../../utils/api';
import FeedItem from './FeedItem';
import StoriesStrip from './StoriesStrip';

function LiveFeedSection({
  liveFeedItems,
  toggleLike,
  handleToggleComments,
  visibleComments,
  currentUserId,
  onDelete,
  cacheBustValues
}) {
  const { user } = useContext(AuthContext);
  const { setLiveFeedItems } = useContext(WebSocketContext);

  const [isLiveFeedLoading, setIsLiveFeedLoading] = useState(false);

  // pagination (Option A: Load More)
  const [page, setPage] = useState(1);
  const limit = 50; // keep stable to avoid creating multiple cache buckets
  const [hasMore, setHasMore] = useState(true);
  const [initialLoaded, setInitialLoaded] = useState(false);

  const buildAvatarUrl = useCallback(
    (item) => {
      const userIdStr = String(item.authorId);
      const cacheBustValue = cacheBustValues?.[userIdStr] || '';
      const baseUrl = item.authorAvatarUrl || '/default-avatar.jpg';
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

  const fetchLiveFeedItems = useCallback(
    async ({ nextPage = 1, append = false } = {}) => {
      if (!user) return;

      setIsLiveFeedLoading(true);
      try {
        const data = await apiFetch(`live-feed?page=${nextPage}&limit=${limit}`, {
          credentials: 'include'
        });

        const items = Array.isArray(data) ? data : [];

        // If server returns fewer than limit, we're likely at the end.
        setHasMore(items.length === limit);

        setLiveFeedItems((prev) => {
          if (!append) return items;
          return mergeDedupeById(prev, items);
        });

        setPage(nextPage);
        setInitialLoaded(true);
      } catch (error) {
        console.error('Error fetching live feed items:', error);
        if (!append) setLiveFeedItems([]);
      } finally {
        setIsLiveFeedLoading(false);
      }
    },
    [user, limit, setLiveFeedItems, mergeDedupeById]
  );

  // initial load / user change
  useEffect(() => {
    if (!user) return;
    setPage(1);
    setHasMore(true);
    setInitialLoaded(false);
    fetchLiveFeedItems({ nextPage: 1, append: false });
  }, [user, fetchLiveFeedItems]);

  const handleLoadMore = useCallback(() => {
    if (isLiveFeedLoading || !hasMore) return;
    fetchLiveFeedItems({ nextPage: page + 1, append: true });
  }, [isLiveFeedLoading, hasMore, fetchLiveFeedItems, page]);

  // Enrich items with cache-busted avatars once per render
  const renderedItems = useMemo(() => {
    if (!Array.isArray(liveFeedItems)) return [];
    return liveFeedItems.map((item) => ({
      ...item,
      authorAvatarUrl: buildAvatarUrl(item)
    }));
  }, [liveFeedItems, buildAvatarUrl]);

  return (
    <div
      className="live-feed-section"
      id="live-feed"
      role="tabpanel"
      aria-labelledby="tab-live-feed"
    >
      <h2>Live Feed</h2>

      <StoriesStrip />

      <div className="live-feed-items">
        {isLiveFeedLoading && !initialLoaded ? (
          <p>Loading live feed...</p>
        ) : renderedItems.length === 0 ? (
          <p>No live feed items to display.</p>
        ) : (
          renderedItems.map((item) => (
            <FeedItem
              key={item.id}
              item={item}
              toggleLike={toggleLike}
              handleToggleComments={handleToggleComments}
              visibleComments={visibleComments}
              onDelete={onDelete}
              showLikeButton={true}
            />
          ))
        )}
      </div>

      {/* Load more */}
      {renderedItems.length > 0 && (
        <div style={{ display: 'flex', justifyContent: 'center', marginTop: 16 }}>
          {hasMore ? (
            <button
              type="button"
              onClick={handleLoadMore}
              disabled={isLiveFeedLoading}
              style={{
                padding: '10px 14px',
                borderRadius: 10,
                border: '1px solid #e5e7eb',
                background: isLiveFeedLoading ? '#f3f4f6' : '#111827',
                color: isLiveFeedLoading ? '#6b7280' : '#ffffff',
                fontWeight: 600,
                cursor: isLiveFeedLoading ? 'not-allowed' : 'pointer'
              }}
            >
              {isLiveFeedLoading ? 'Loading…' : 'Load more'}
            </button>
          ) : (
            <span style={{ color: '#6b7280', fontWeight: 600 }}>You’re all caught up.</span>
          )}
        </div>
      )}
    </div>
  );
}

export default LiveFeedSection;
