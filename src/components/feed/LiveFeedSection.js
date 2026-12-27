// LiveFeedSection.js
import React, { useCallback, useEffect, useMemo, useState, useContext } from 'react';
import { AuthContext } from '../../context/AuthContext';
import { WebSocketContext } from '../../context/WebSocketContext';
import { apiFetch } from '../../utils/api';
import { extractFeedItems } from '../../utils/feedResponse';
import FeedItem from './FeedItem';
import StoriesStrip from './StoriesStrip';
import { useInfiniteScroll } from '../../hooks/useInfiniteScroll';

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

  // pagination
  const [page, setPage] = useState(1);
  const limit = 5;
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
    for (const item of next) if (!seen.has(item.id)) merged.push(item);
    return merged;
  }, []);

  const fetchLiveFeedItems = useCallback(
    async ({ nextPage = 1, append = false } = {}) => {
      if (!user) return;

      setIsLiveFeedLoading(true);
      try {
        const data = await apiFetch(`live-feed?page=${nextPage}&limit=${limit}`, {
          credentials: 'include',
          cache: 'no-store'
        });

        const items = extractFeedItems(data);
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

  useEffect(() => {
    if (!user) return;

    setPage(1);
    setHasMore(true);
    setInitialLoaded(false);

    fetchLiveFeedItems({ nextPage: 1, append: false });
  }, [user, fetchLiveFeedItems]);

  const loadNextPage = useCallback(() => {
    if (isLiveFeedLoading || !hasMore) return;
    fetchLiveFeedItems({ nextPage: page + 1, append: true });
  }, [isLiveFeedLoading, hasMore, fetchLiveFeedItems, page]);

  const { sentinelRef } = useInfiniteScroll({
    onLoadMore: loadNextPage,
    enabled: initialLoaded && hasMore && !isLiveFeedLoading,
    rootMargin: '600px 0px',
    threshold: 0.01
  });

  const renderedItems = useMemo(() => {
    if (!Array.isArray(liveFeedItems)) return [];
    return liveFeedItems.map((item) => ({
      ...item,
      authorAvatarUrl: buildAvatarUrl(item)
    }));
  }, [liveFeedItems, buildAvatarUrl]);

  return (
    <section
      className="live-feed-section"
      id="shared-feed"
      role="tabpanel"
      aria-labelledby="tab-shared-feed"
    >
      <h2>Live Feed</h2>

      <StoriesStrip />

      <div className="feed-items feed-items--live">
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
              currentUserId={currentUserId}
              onDelete={onDelete}
              showLikeButton={true}
            />
          ))
        )}
      </div>

      {/* Footer text */}
      {renderedItems.length > 0 && (
        <div style={{ display: 'flex', justifyContent: 'center', marginTop: 16 }}>
          {hasMore ? (
            <span style={{ color: '#6b7280', fontWeight: 600 }}>
              {isLiveFeedLoading ? 'Loading…' : 'Scroll for more'}
            </span>
          ) : (
            <span style={{ color: '#6b7280', fontWeight: 600 }}>You’re all caught up.</span>
          )}
        </div>
      )}

      {/* Sentinel */}
      <div ref={sentinelRef} aria-hidden="true" style={{ height: 1, width: '100%', marginTop: 1 }} />
    </section>
  );
}

export default LiveFeedSection;
