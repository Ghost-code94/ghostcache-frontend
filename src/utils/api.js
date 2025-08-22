// src/utils/api.js

const CSRF_COOKIE = 'csrf_token';
const CSRF_HEADER = 'X-CSRF-Token';

function getCookie(name) {
  const parts = document.cookie.split(';').map((v) => v.trim()).filter(Boolean);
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

export const apiFetch = async (endpoint, options = {}) => {
  const { rawText = false, ...rest } = options;
  const apiUrl = process.env.REACT_APP_API_URL;

  const method = (rest.method || 'GET').toUpperCase();
  const needsCsrf = !['GET', 'HEAD', 'OPTIONS'].includes(method);

  const headers = { ...(rest.headers || {}) };

  if (needsCsrf) {
    const csrf = getCookie(CSRF_COOKIE);
    if (csrf) headers[CSRF_HEADER] = csrf;
  }

  // Determine the request body and set Content-Type for any non-FormData body
  let body = rest.body;
  const isFormData = body instanceof FormData;
  const isStringBody = typeof body === 'string';

  // ✅ Always send JSON content type when there's a body and it's not FormData.
  //    This covers already-stringified JSON too.
  if (body && !isFormData && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  if (isFormData) {
    // leave as-is
  } else if (isStringBody) {
    // leave string as-is (don't double-stringify)
  } else if (body) {
    // stringify plain objects
    body = JSON.stringify(body);
  }

  const config = {
    credentials: 'include',
    ...rest,
    method,
    headers,
    body,
  };

  try {
    let response = await fetch(`${apiUrl}/${endpoint}`, config);

    // One-time CSRF retry
    if (response.status === 403) {
      try {
        await fetch(`${apiUrl}/auth/csrf`, { credentials: 'include' });
        const refreshed = getCookie(CSRF_COOKIE);
        if (needsCsrf && refreshed) {
          config.headers[CSRF_HEADER] = refreshed;
          response = await fetch(`${apiUrl}/${endpoint}`, config);
        }
      } catch { /* swallow; fall through */ }
    }

    if (response.status === 204) return rawText ? '' : {};

    const contentType = response.headers.get('content-type') || '';
    const isJson = contentType.includes('application/json');

    const data = rawText
      ? await response.text().catch(() => '')
      : isJson
      ? await response.json().catch(() => null)
      : await response.text().catch(() => null);

    if (!response.ok) {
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

    if (rawText) return typeof data === 'string' ? data : '';
    return isJson ? data ?? {} : {};
  } catch (error) {
    if (error instanceof Error) throw error;
    const e = new Error('An unknown error occurred.');
    e.originalError = error;
    throw e;
  }
};
