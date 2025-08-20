// Helper to build cache-busted URL
export function buildImageUrl(url, id, cacheBustValues, defaultUrl) {
    const baseUrl = url || defaultUrl;
    const cacheBust = cacheBustValues[String(id)] || '';
    const sep = baseUrl.includes('?') ? '&' : '?';
    return cacheBust ? `${baseUrl}${sep}cacheBust=${cacheBust}` : baseUrl;
  }
  