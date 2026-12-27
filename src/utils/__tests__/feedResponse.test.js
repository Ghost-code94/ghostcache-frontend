import { describe, expect, it } from 'vitest';
import { extractFeedItems } from '../feedResponse';

describe('extractFeedItems', () => {
  const items = [{ id: 1 }, { id: 2 }];

  it('returns raw array feed responses', () => {
    expect(extractFeedItems(items)).toEqual(items);
  });

  it('returns wrapped feed item arrays', () => {
    expect(extractFeedItems({ items })).toEqual(items);
    expect(extractFeedItems({ feedItems: items })).toEqual(items);
    expect(extractFeedItems({ data: { items } })).toEqual(items);
    expect(extractFeedItems({ data: { feedItems: items } })).toEqual(items);
  });

  it('returns a single created feed item as a one-item array', () => {
    expect(extractFeedItems({ feedItem: { id: 3 } })).toEqual([{ id: 3 }]);
    expect(extractFeedItems({ item: { id: 4 } })).toEqual([{ id: 4 }]);
  });

  it('returns an empty array for unknown or empty responses', () => {
    expect(extractFeedItems(null)).toEqual([]);
    expect(extractFeedItems({})).toEqual([]);
    expect(extractFeedItems({ data: { nodes: items } })).toEqual([]);
  });
});
