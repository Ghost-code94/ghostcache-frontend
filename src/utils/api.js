// src/utils/api.js
import { UI } from '../ui/constants';
import { notify } from '../ui/toast';
import { resolveApiBase, resolveCsrfCookieName, resolveMediaUrl } from './runtimeConfig';

const CSRF_HEADER = 'X-CSRF-Token';

export function normalizeApiMediaUrls(value) {
  if (Array.isArray(value)) return value.map(normalizeApiMediaUrls);
  if (!value || typeof value !== 'object') return value;

  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => {
      if (typeof entry === 'string' && /(?:url|src)$/i.test(key)) {
        return [key, resolveMediaUrl(entry)];
      }
      return [key, normalizeApiMediaUrls(entry)];
    })
  );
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

function csrfBootstrapPath(apiBase) {
  const normalized = String(apiBase || '').replace(/\/+$/, '');
  if (!normalized) return 'api/auth/csrf';
  return /\/api$/i.test(normalized) ? 'auth/csrf' : 'api/auth/csrf';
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
    csrfRetry = true,
    authRetry = true,
    suppressAuthToast = false,
    suppressSubscriptionToast = false,
    showAuthToast,
    signal,
    ...rest
  } = options;

  const apiUrl = resolveApiBase();
  const csrfCookie = resolveCsrfCookieName();
  const url = joinUrl(apiUrl, endpoint);
  const csrfPath = csrfBootstrapPath(apiUrl);

  const method = (_method || 'GET').toUpperCase();
  const shouldShowAuthToast = showAuthToast ?? method !== 'GET';
  const needsCsrf = !['GET', 'HEAD', 'OPTIONS'].includes(method);

  // Build headers
  const headers = { ...(_headers || {}) };

  // Accept header: prefer text when rawText requested (still allow JSON)
  if (!headers.Accept) {
    headers.Accept = rawText
      ? 'text/markdown, text/plain, application/json;q=0.5'
      : 'application/json, text/plain;q=0.5';
  }

  // Ensure we have a CSRF token before state-changing requests.
  // This avoids first-request 403s and reduces replay-prone retry flows.
  if (needsCsrf && !getCookie(csrfCookie)) {
    try {
      await fetch(joinUrl(apiUrl, csrfPath), { credentials: 'include' });
    } catch {
      // ignore and continue; request may still succeed if token already valid server-side
    }
  }

  // Attach CSRF header to state-changing requests if cookie is present
  if (needsCsrf) {
    const csrf = getCookie(csrfCookie);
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

  // Some session backends can momentarily fail under load; a single retry avoids
  // redirect churn from transient 401s while preserving hard 401 behavior.
  if (authRetry && response.status === 401 && method === 'GET') {
    await new Promise((resolve) => setTimeout(resolve, 150));
    response = await fetch(url, config);
  }

  if (csrfRetry && response.status === 403) {
    try {
      // Attempt to refresh CSRF token
      await fetch(joinUrl(apiUrl, csrfPath), { credentials: 'include' });
      const refreshed = getCookie(csrfCookie);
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
    // Guard against SPA fallback responses when API base URL is misconfigured.
    if (contentType.includes('text/html')) {
      throw Object.assign(new Error('Invalid API response (HTML) - check API base URL/proxy configuration.'), {
        status: response.status || 502,
        errorCode: 'INVALID_API_RESPONSE',
      });
    }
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

    // Centralized one-time notifications for common classes
    if (response.status === 402 && !suppressSubscriptionToast) {
      notify.once(
        'subscription-required',
        'error',
        'subscription-required',
        message || 'Subscription required. Please upgrade to continue.',
        5000
      );
    }

    if (response.status === 401 && shouldShowAuthToast && !suppressAuthToast) {
      notify.once(
        'unauthorized',
        'error',
        'auth-expired',
        'Your session expired. Please log in again.',
        120000
      );
    }

    if (response.status === 429) {
      notify.once(
        'rate-limit',
        'info',
        'rate-limit',
        'Slow down a bit. Too many requests.',
        3000
      );
    }

    if (response.status === 413) {
      notify.once(
        'payload-too-large',
        'error',
        'payload-too-large',
        message || 'That file is too large to upload.',
        5000
      );
    }

    if (response.status >= 500) {
      notify.once(
        'server-error',
        'error',
        'server-error',
        'Server error. Please try again soon.',
        4000
      );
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
    : normalizeApiMediaUrls(
        isJson ? payload ?? {} : typeof payload === 'object' ? payload : {}
      );
};
