function joinUrl(base, path) {
  const b = String(base || '').replace(/\/+$/, '');
  const p = String(path || '').replace(/^\/+/, '');
  return `${b}/${p}`;
}

function browserOrigin() {
  return typeof window !== 'undefined' ? window.location.origin : '';
}

function edgeRuntimeConfig() {
  if (typeof globalThis === 'undefined') return null;
  const value = globalThis.__GHOSTCACHE_RUNTIME__;
  return value && typeof value === 'object' ? value : null;
}

export function defaultApiBaseForHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  if (host === 'ghostcache.app' || host === 'www.ghostcache.app') {
    return 'https://dev.ghostcache.app/api';
  }
  return '/api';
}

export function csrfCookieNameForHost(hostname) {
  return String(hostname || '').toLowerCase() === 'aws-dev.ghostcache.app'
    ? 'csrf_token_aws_dev'
    : 'csrf_token';
}

export function resolveCsrfCookieName() {
  const configuredName = String(edgeRuntimeConfig()?.csrfCookieName || '').trim();
  if (configuredName) return configuredName;
  return csrfCookieNameForHost(
    typeof window !== 'undefined' ? window.location.hostname : ''
  );
}

export function resolveApiBase() {
  const configuredApiUrl = String(import.meta.env.REACT_APP_API_URL || '').trim();
  if (configuredApiUrl) return configuredApiUrl.replace(/\/+$/, '');
  const runtimeApiBase = String(edgeRuntimeConfig()?.apiBase || '').trim();
  if (runtimeApiBase) return runtimeApiBase.replace(/\/+$/, '');
  if (typeof window !== 'undefined') {
    return defaultApiBaseForHost(window.location.hostname);
  }
  return '/api';
}

export function resolveMediaUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return raw;
  if (!/^\/?media\//i.test(raw)) return raw;

  try {
    const fallbackOrigin = browserOrigin() || 'http://localhost';
    const api = new URL(resolveApiBase(), fallbackOrigin);
    const mediaPath = raw.startsWith('/') ? raw : `/${raw}`;
    return new URL(mediaPath, `${api.origin}/`).toString();
  } catch {
    return raw;
  }
}

export function resolveWebSocketBase() {
  const wsValue = String(import.meta.env.REACT_APP_WEBSOCKET_URL || '').trim();
  const runtimeWsValue = String(edgeRuntimeConfig()?.webSocketBase || '').trim();
  const apiValue = resolveApiBase();
  const origin = browserOrigin();
  const fallbackBase = origin || apiValue || '/ws';

  try {
    const value = wsValue || runtimeWsValue || apiValue || '/ws';
    const u = new URL(value, fallbackBase);
    if (u.protocol === 'http:') u.protocol = 'ws:';
    if (u.protocol === 'https:') u.protocol = 'wss:';
    if (!u.pathname || u.pathname === '/' || /\/dashboard\/?$/i.test(u.pathname)) {
      u.pathname = '/ws';
    }
    if (!/\/ws(\/|$)/i.test(u.pathname)) {
      u.pathname = '/ws';
    }
    u.search = '';
    u.hash = '';
    return u.toString().replace(/\/$/, '');
  } catch {
    const originUrl = browserOrigin();
    if (!originUrl) return '/ws';
    const u = new URL('/ws', originUrl);
    u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
    return u.toString().replace(/\/$/, '');
  }
}

export function buildApiUrl(path) {
  return joinUrl(resolveApiBase(), path);
}
