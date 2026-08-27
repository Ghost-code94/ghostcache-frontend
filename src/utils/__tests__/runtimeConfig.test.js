import { afterEach, describe, expect, it } from 'vitest';
// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://ghostcache.app/" }
import {
  csrfCookieNameForHost,
  defaultApiBaseForHost,
  resolveApiBase,
  resolveCsrfCookieName,
  resolveMediaUrl,
  resolveWebSocketBase,
} from '../runtimeConfig';

afterEach(() => {
  delete globalThis.__GHOSTCACHE_RUNTIME__;
});

describe('runtime API base fallback', () => {
  it('keeps public frontend API traffic on the edge origin', () => {
    expect(defaultApiBaseForHost('ghostcache.app')).toBe('/api');
    expect(defaultApiBaseForHost('www.ghostcache.app')).toBe('/api');
  });

  it('keeps relative API routing for local and AWS-style hosts', () => {
    expect(defaultApiBaseForHost('localhost')).toBe('/api');
    expect(defaultApiBaseForHost('aws-dev.ghostcache.app')).toBe('/api');
  });

  it('isolates the AWS CSRF cookie from the production parent-domain cookie', () => {
    expect(csrfCookieNameForHost('ghostcache.app')).toBe('csrf_token');
    expect(csrfCookieNameForHost('aws-dev.ghostcache.app')).toBe('csrf_token_aws_dev');
  });

  it('uses one edge runtime selection consistently across API, WebSocket, and CSRF behavior', () => {
    globalThis.__GHOSTCACHE_RUNTIME__ = {
      runtime: 'aws',
      apiBase: '/api',
      webSocketBase: '/ws',
      csrfCookieName: 'csrf_token_aws_dev',
    };

    expect(resolveApiBase()).toBe('/api');
    expect(resolveWebSocketBase()).toBe('wss://ghostcache.app/ws');
    expect(resolveCsrfCookieName()).toBe('csrf_token_aws_dev');

    delete globalThis.__GHOSTCACHE_RUNTIME__;
    expect(resolveApiBase()).toBe('/api');
    expect(resolveWebSocketBase()).toBe('wss://ghostcache.app/ws');
    expect(resolveCsrfCookieName()).toBe('csrf_token');
  });

  it('resolves protected relative media against the API origin', () => {
    expect(resolveMediaUrl('/media/useruploads/avatars/13/avatar.jpg')).toBe(
      'https://ghostcache.app/media/useruploads/avatars/13/avatar.jpg'
    );
    expect(resolveMediaUrl(
      'https://dev.ghostcache.app/media/useruploads/avatars/13/avatar.jpg?cacheBust=7'
    )).toBe(
      'https://ghostcache.app/media/useruploads/avatars/13/avatar.jpg?cacheBust=7'
    );
    expect(resolveMediaUrl('https://cdn.example/avatar.jpg')).toBe(
      'https://cdn.example/avatar.jpg'
    );
  });
});
