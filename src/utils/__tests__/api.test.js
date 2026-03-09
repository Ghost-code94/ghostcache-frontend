import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../api';

vi.mock('../../ui/toast', () => ({
  notify: {
    once: vi.fn(),
  },
}));

function mockResponse({
  status = 200,
  ok = true,
  contentType = 'application/json',
  json = {},
  text = '',
}) {
  return {
    status,
    ok,
    statusText: ok ? 'OK' : 'Error',
    headers: {
      get: (key) => (key?.toLowerCase() === 'content-type' ? contentType : null),
    },
    json: vi.fn().mockResolvedValue(json),
    text: vi.fn().mockResolvedValue(text),
  };
}

describe('apiFetch auth safety', () => {
  const previousFetch = globalThis.fetch;
  const previousApiUrl = import.meta.env.REACT_APP_API_URL;

  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(document, 'cookie', {
      value: '',
      writable: true,
      configurable: true,
    });
    globalThis.fetch = vi.fn();
    import.meta.env.REACT_APP_API_URL = '';
  });

  afterEach(() => {
    globalThis.fetch = previousFetch;
    import.meta.env.REACT_APP_API_URL = previousApiUrl;
  });

  it('defaults to /api base for login requests when env is unset', async () => {
    globalThis.fetch
      .mockResolvedValueOnce(mockResponse({ status: 204, ok: true, contentType: 'text/plain', text: '' }))
      .mockResolvedValueOnce(mockResponse({ status: 200, ok: true, contentType: 'application/json', json: { message: 'ok' } }));

    await apiFetch('login', { method: 'POST', body: { email: 'x@y.com', password: 'abc12345' } });

    expect(globalThis.fetch).toHaveBeenNthCalledWith(1, '/api/auth/csrf', { credentials: 'include' });
    expect(globalThis.fetch).toHaveBeenNthCalledWith(
      2,
      '/api/login',
      expect.objectContaining({
        credentials: 'include',
        method: 'POST',
      })
    );
  });

  it('throws when API endpoint returns HTML fallback content', async () => {
    globalThis.fetch
      .mockResolvedValueOnce(mockResponse({ status: 204, ok: true, contentType: 'text/plain', text: '' }))
      .mockResolvedValueOnce(
        mockResponse({
          status: 200,
          ok: true,
          contentType: 'text/html; charset=utf-8',
          text: '<html><body>fallback</body></html>',
        })
      );

    await expect(
      apiFetch('login', { method: 'POST', body: { email: 'x@y.com', password: 'abc12345' } })
    ).rejects.toMatchObject({
      errorCode: 'INVALID_API_RESPONSE',
    });
  });
});

