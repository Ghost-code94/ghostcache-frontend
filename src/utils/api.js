// src/utils/api.js
import { toast } from 'react-toastify';
import { UI } from '../ui/constants';

const CSRF_COOKIE = 'csrf_token';
const CSRF_HEADER = 'X-CSRF-Token';

const TOAST_CONTAINER = UI.toastContainer.containerId;

const toastOpts = (id) => ({
  containerId: TOAST_CONTAINER,
  toastId: id,
  ...UI.toast,
});

const shown = new Map(); // key -> timestamp

function toastOnce(key, fn, ttlMs = 3000) {
  const now = Date.now();
  const last = shown.get(key) || 0;
  if (now - last < ttlMs) return;
  shown.set(key, now);
  fn();
}

/**
 * Read a cookie value (last non-empty), safely URL-decodes it.
 */
function getCookie(name) {
  const parts = document.cookie
    .split(';')
    .map((v) => v.trim())
    .filter(Boolean);

  const matches = parts
    .filter((p) => p.startsWith(name + '='))
    .map((p) => p.substring(name.length + 1))
    .filter((v) => v !== '');

  if (matches.length === 0) return undefined;

  const raw = matches[matches.length - 1];
  try {
    return decodeURIComponent(raw.replace(/\+/g, '%20'));
  } catch {
    return raw;
  }
}

/**
 * Build a clean URL: no double slashes if endpoint starts with '/'
 */
function joinUrl(base, path) {
  const b = (base || '').replace(/\/+$/, '');
  const p = String(path || '').replace(/^\/+/, '');
  return `${b}/${p}`;
}

/**
 * apiFetch(endpoint, options)
 *
 * Options:
 * - method: HTTP method (default: GET)
 * - headers: extra headers
 * - body: request body (string | FormData | object)
 * - json: convenience; if provided, overrides body and will be JSON.stringified
 * - rawText: boolean. If true, returns response as text (e.g., markdown export).
 * - signal: AbortSignal
 *
 * Behavior:
 * - For state-changing requests, a CSRF header is automatically attached (if cookie present).
 * - One-time CSRF refresh retry on 403.
 * - 204 → returns {} or '' (when rawText).
 * - On error, throws Error with { status, errorCode, details }.
 * - On success, returns parsed JSON object (or raw string if rawText = true).
 */
export const apiFetch = async (endpoint, options = {}) => {
  const {
    method: _method,
    headers: _headers,
    body: _body,
    json,
    rawText = false,
    signal,
    ...rest
  } = options;

  const apiUrl = process.env.REACT_APP_API_URL;
  const url = joinUrl(apiUrl, endpoint);

  const method = (_method || 'GET').toUpperCase();
  const needsCsrf = !['GET', 'HEAD', 'OPTIONS'].includes(method);

  // Build headers
  const headers = { ...(_headers || {}) };

  // Accept header: prefer text when rawText requested (still allow JSON)
  if (!headers.Accept) {
    headers.Accept = rawText
      ? 'text/markdown, text/plain, application/json;q=0.5'
      : 'application/json, text/plain;q=0.5';
  }

  // Attach CSRF header to state-changing requests if cookie is present
  if (needsCsrf) {
    const csrf = getCookie(CSRF_COOKIE);
    if (csrf) headers[CSRF_HEADER] = csrf;
  }

  // Determine request body
  let body = _body;

  // If 'json' option is provided, it wins and sets JSON Content-Type
  if (json !== undefined) {
    if (!headers['Content-Type']) headers['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  } else if (body instanceof FormData) {
    // Let the browser set Content-Type + boundary
  } else if (typeof body === 'string') {
    // If caller passed a string body and forgot content type, default to JSON
    if (!headers['Content-Type']) headers['Content-Type'] = 'application/json';
  } else if (body && typeof body === 'object') {
    // Plain object → JSON
    if (!headers['Content-Type']) headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }

  // Base fetch config
  const config = {
    credentials: 'include', // send session cookie
    method,
    headers,
    body,
    signal,
    ...rest,
  };

  // Execute request with one-time CSRF refresh retry on 403
  let response = await fetch(url, config);

  if (response.status === 403) {
    try {
      // Attempt to refresh CSRF token
      await fetch(joinUrl(apiUrl, 'auth/csrf'), { credentials: 'include' });
      const refreshed = getCookie(CSRF_COOKIE);
      if (needsCsrf && refreshed) {
        const retryHeaders = { ...headers, [CSRF_HEADER]: refreshed };
        response = await fetch(url, { ...config, headers: retryHeaders });
      }
    } catch {
      // ignore; fall through to error handling
    }
  }

  // 204 No Content
  if (response.status === 204) return rawText ? '' : {};

  // Parse based on content type or rawText flag
  const contentType = response.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');

  const parseOk = async () => {
    if (rawText) return response.text(); // caller expects raw text (e.g., markdown)
    if (isJson) return response.json().catch(() => ({}));
    // Fallback: try text, return { message } if present
    const t = await response.text().catch(() => '');
    return t ? { message: t } : {};
  };

  const payload = await parseOk();

  if (!response.ok) {
    const message =
      (isJson && payload && (payload.message || payload.error)) ||
      (rawText && typeof payload === 'string' && payload) ||
      response.statusText ||
      'API request failed';

    // ✅ Toast on subscription/tier/quota requirement
    if (response.status === 402) {
      toastOnce('subscription-required', () => {
        toast.error(
          message || 'Subscription required. Please upgrade to continue.',
          toastOpts('subscription-required')
        );
      }, 5000);
    }

    if (response.status === 401) {
      // Optional: avoid toast if you auto-redirect to login elsewhere
      toastOnce('unauthorized', () => {
        toast.error('Your session expired. Please log in again.', toastOpts('auth-expired'));
      }, 5000);
    }
  
    if (response.status === 429) {
      toastOnce('rate-limit', () => {
        toast.info('Slow down a bit. Too many requests.', toastOpts('rate-limit'));
      }, 3000);
    }
  
    if (response.status >= 500) {
      toastOnce('server-error', () => {
        toast.error('Server error. Please try again soon.', toastOpts('server-error'));
      }, 4000);
    }

    const err = new Error(message);
    err.status = response.status;
    err.errorCode = (isJson && payload && payload.errorCode) || 'API_ERROR';
    err.details = payload;
    throw err;
  }

  // Success
  return rawText
    ? (typeof payload === 'string' ? payload : '')
    : (isJson ? (payload ?? {}) : (typeof payload === 'object' ? payload : {}));
};
