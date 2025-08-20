// src/utils/api.js

const CSRF_COOKIE = 'csrf_token';
const CSRF_HEADER = 'X-CSRF-Token';

// Cookie reader: returns the LAST non-empty value and URL‑decodes it
function getCookie(name) {
  const parts = document.cookie.split(';').map((v) => v.trim()).filter(Boolean);
  const matches = parts
    .filter((p) => p.startsWith(name + '='))
    .map((p) => p.substring(name.length + 1))
    .filter((v) => v !== ''); // ignore empty values

  if (matches.length === 0) return undefined;

  const raw = matches[matches.length - 1];
  // Some browsers encode '_' etc. Ensure proper decoding; also handle '+' → space.
  try {
    return decodeURIComponent(raw.replace(/\+/g, '%20'));
  } catch {
    return raw;
  }
}

export const apiFetch = async (endpoint, options = {}) => {
  const apiUrl = process.env.REACT_APP_API_URL;

  const method = (options.method || 'GET').toUpperCase();
  const needsCsrf = !['GET', 'HEAD', 'OPTIONS'].includes(method);

  const headers = {
    ...(options.headers || {}),
  };

  // Add CSRF header for state-changing requests
  if (needsCsrf) {
    const csrf = getCookie(CSRF_COOKIE); // must be readable (not HttpOnly)
    if (csrf) headers[CSRF_HEADER] = csrf; // only attach if present
  }

  // If the request has a body and it's not FormData, set Content-Type
  if (options.body && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  const config = {
    credentials: 'include', // send session cookie
    ...options,
    method,
    headers,
    body:
      options.body instanceof FormData
        ? options.body
        : options.body
        ? JSON.stringify(options.body)
        : undefined,
  };

  try {
    let response = await fetch(`${apiUrl}/${endpoint}`, config);

    // Optional: one-time retry if CSRF failed -> fetch fresh token, then retry
    if (response.status === 403) {
      try {
        // Adjust this path if your base URL doesn't already include /api
        await fetch(`${apiUrl}/auth/csrf`, { credentials: 'include' });
        const refreshed = getCookie(CSRF_COOKIE);
        if (needsCsrf && refreshed) {
          config.headers[CSRF_HEADER] = refreshed;
          response = await fetch(`${apiUrl}/${endpoint}`, config);
        }
      } catch {
        /* ignore, we'll fall through and surface the 403 */
      }
    }

    const contentType = response.headers.get('content-type');
    const isJson = contentType && contentType.includes('application/json');
    const data = isJson ? await response.json().catch(() => null)
                        : await response.text().catch(() => null);

    if (!response.ok) {
      const err = new Error((data && (data.message || data.error)) || 'API request failed');
      err.status = response.status;
      err.errorCode = (data && data.errorCode) || 'API_ERROR';
      err.details = data;
      throw err;
    }

    return isJson ? data : {};
  } catch (error) {
    if (error instanceof Error) throw error;
    const e = new Error('An unknown error occurred.');
    e.originalError = error;
    throw e;
  }
};
