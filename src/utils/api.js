// src/utils/api.js

const CSRF_COOKIE = 'csrf_token';
const CSRF_HEADER = 'X-CSRF-Token';

// Cookie reader: returns the LAST non-empty value and URL-decodes it
function getCookie(name) {
  const parts = document.cookie
    .split(';')
    .map((v) => v.trim())
    .filter(Boolean);

  const matches = parts
    .filter((p) => p.startsWith(name + '='))
    .map((p) => p.substring(name.length + 1))
    .filter((v) => v !== ''); // ignore empty values

  if (matches.length === 0) return undefined;

  const raw = matches[matches.length - 1];
  try {
    // handle '+' → space before decode
    return decodeURIComponent(raw.replace(/\+/g, '%20'));
  } catch {
    return raw;
  }
}

/**
 * apiFetch(endpoint, options)
 *
 * Enhancements:
 * - Avoid double-stringifying bodies (strings pass through; objects are JSON-encoded).
 * - Add `rawText: true` to receive plain text (e.g., Markdown export).
 * - Keeps CSRF retry flow on 403.
 */
export const apiFetch = async (endpoint, options = {}) => {
  const {
    rawText = false,            // <- NEW: return raw text when true
    ...rest
  } = options;

  const apiUrl = process.env.REACT_APP_API_URL;

  const method = (rest.method || 'GET').toUpperCase();
  const needsCsrf = !['GET', 'HEAD', 'OPTIONS'].includes(method);

  // Build headers
  const headers = { ...(rest.headers || {}) };

  // Add CSRF header for state-changing requests
  if (needsCsrf) {
    const csrf = getCookie(CSRF_COOKIE); // must be readable (not HttpOnly)
    if (csrf) headers[CSRF_HEADER] = csrf; // only attach if present
  }

  // Determine body & content-type
  let body = rest.body;

  const isFormData = body instanceof FormData;
  const isStringBody = typeof body === 'string' && !isFormData;

  // Only set Content-Type when we're sending JSON (not FormData, not string unless caller set it)
  if (body && !isFormData && !isStringBody && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  if (isFormData) {
    // leave body as-is
  } else if (isStringBody) {
    // leave as provided
  } else if (body) {
    // JSON-encode plain objects
    body = JSON.stringify(body);
  }

  const config = {
    credentials: 'include', // send session cookie
    ...rest,
    method,
    headers,
    body,
  };

  try {
    let response = await fetch(`${apiUrl}/${endpoint}`, config);

    // Optional: one-time retry if CSRF failed -> fetch fresh token, then retry
    if (response.status === 403) {
      try {
        await fetch(`${apiUrl}/auth/csrf`, { credentials: 'include' });
        const refreshed = getCookie(CSRF_COOKIE);
        if (needsCsrf && refreshed) {
          config.headers[CSRF_HEADER] = refreshed;
          response = await fetch(`${apiUrl}/${endpoint}`, config);
        }
      } catch {
        // ignore; fall through to normal error handling
      }
    }

    // No content
    if (response.status === 204) {
      return rawText ? '' : {};
    }

    const contentType = response.headers.get('content-type') || '';
    const isJson = contentType.includes('application/json');

    // Choose how to read the body
    const data = rawText
      ? await response.text().catch(() => '')
      : isJson
      ? await response.json().catch(() => null)
      : await response.text().catch(() => null);

    if (!response.ok) {
      // Best-effort message
      const message =
        (isJson && data && (data.message || data.error)) ||
        (rawText && typeof data === 'string' && data) ||
        response.statusText ||
        'API request failed';

      const err = new Error(message);
      err.status = response.status;
      err.errorCode = (isJson && data && data.errorCode) || 'API_ERROR';
      err.details = data;
      throw err;
    }

    // Success
    if (rawText) return typeof data === 'string' ? data : '';
    return isJson ? data ?? {} : {};
  } catch (error) {
    if (error instanceof Error) throw error;
    const e = new Error('An unknown error occurred.');
    e.originalError = error;
    throw e;
  }
};
