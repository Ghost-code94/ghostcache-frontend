// @vitest-environment-options { "url": "https://aws-dev.ghostcache.app/" }
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../api';
import { notify } from '../../ui/toast';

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

  it('uses the isolated AWS CSRF cookie when both parent and host tokens exist', async () => {
    document.cookie = 'csrf_token=production-token; csrf_token_aws_dev=aws-token';
    globalThis.fetch.mockResolvedValueOnce(
      mockResponse({ status: 200, ok: true, contentType: 'application/json', json: { message: 'ok' } })
    );

    await apiFetch('posts', { method: 'POST', body: { content: 'hello' } });

    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(globalThis.fetch).toHaveBeenCalledWith(
      '/api/posts',
      expect.objectContaining({
        headers: expect.objectContaining({ 'X-CSRF-Token': 'aws-token' }),
      })
    );
  });

  it('normalizes nested protected media URLs to the API origin', async () => {
    globalThis.fetch.mockResolvedValueOnce(
      mockResponse({
        json: {
          user: {
            avatarUrl: '/media/useruploads/avatars/13/avatar.jpg',
          },
        },
      })
    );

    const result = await apiFetch('user-info');

    expect(result.user.avatarUrl).toBe(
      'https://aws-dev.ghostcache.app/media/useruploads/avatars/13/avatar.jpg'
    );
  });

  it('shows a user-facing notification for payload-too-large responses', async () => {
    document.cookie = 'csrf_token_aws_dev=aws-token';
    globalThis.fetch.mockResolvedValueOnce(
      mockResponse({
        status: 413,
        ok: false,
        json: { error: 'File is too large.' },
      })
    );

    await expect(
      apiFetch('upload/avatar', { method: 'POST', body: new FormData() })
    ).rejects.toMatchObject({ status: 413 });

    expect(notify.once).toHaveBeenCalledWith(
      'payload-too-large',
      'error',
      'payload-too-large',
      'File is too large.',
      5000
    );
  });

  it('can suppress the shared subscription toast for optional paid operations', async () => {
    globalThis.fetch.mockResolvedValueOnce(
      mockResponse({
        status: 402,
        ok: false,
        json: { error: 'Cloud backup requires Starter.' },
      })
    );

    await expect(
      apiFetch('e2ee/backup', {
        method: 'GET',
        suppressSubscriptionToast: true,
      })
    ).rejects.toMatchObject({ status: 402 });

    expect(notify.once).not.toHaveBeenCalled();
  });
});
