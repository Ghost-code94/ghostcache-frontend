export function extractFeedItems(response) {
  if (Array.isArray(response)) return response;

  const candidates = [
    response?.items,
    response?.feedItems,
    response?.data,
    response?.data?.items,
    response?.data?.feedItems,
    response?.feedItem ? [response.feedItem] : null,
    response?.item ? [response.item] : null,
  ];

  return candidates.find(Array.isArray) || [];
}
