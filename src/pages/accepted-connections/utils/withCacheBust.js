export function withCacheBust(url, bustValue) {
    if (!url) return '/default-avatar.jpg';
    const sep = url.includes('?') ? '&' : '?';
    return bustValue ? `${url}${sep}cacheBust=${bustValue}` : url;
  }
  