import { useEffect, useRef } from 'react';

/**
 * useInfiniteScroll
 *
 * Watches a "sentinel" element and calls `onLoadMore` when it comes into view.
 *
 * @param {Object} params
 * @param {Function} params.onLoadMore - Called when sentinel intersects.
 * @param {boolean} params.enabled - If false, observer is disconnected.
 * @param {string} [params.rootMargin='600px 0px'] - Prefetch distance.
 * @param {number|number[]} [params.threshold=0.01] - Intersection threshold(s).
 * @param {Element|null} [params.root=null] - Scroll container (null = viewport).
 *
 * @returns {{ sentinelRef: import('react').RefObject<HTMLDivElement> }}
 */
export function useInfiniteScroll({
  onLoadMore,
  enabled,
  rootMargin = '600px 0px',
  threshold = 0.01,
  root = null
}) {
  const sentinelRef = useRef(null);
  const observerRef = useRef(null);

  useEffect(() => {
    const el = sentinelRef.current;

    // If not enabled or no element yet, disconnect and bail.
    if (!enabled || !el) {
      if (observerRef.current) observerRef.current.disconnect();
      observerRef.current = null;
      return;
    }

    // Reset observer any time config changes.
    if (observerRef.current) observerRef.current.disconnect();

    observerRef.current = new IntersectionObserver(
      (entries) => {
        const first = entries[0];
        if (!first) return;
        if (first.isIntersecting) onLoadMore?.();
      },
      { root, rootMargin, threshold }
    );

    observerRef.current.observe(el);

    return () => {
      if (observerRef.current) observerRef.current.disconnect();
      observerRef.current = null;
    };
  }, [enabled, onLoadMore, root, rootMargin, threshold]);

  return { sentinelRef };
}
