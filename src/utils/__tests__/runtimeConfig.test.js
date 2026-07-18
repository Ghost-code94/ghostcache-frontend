import { describe, expect, it } from 'vitest';
import { csrfCookieNameForHost, defaultApiBaseForHost } from '../runtimeConfig';

describe('runtime API base fallback', () => {
  it('uses the Fly API origin on the public frontend host', () => {
    expect(defaultApiBaseForHost('ghostcache.app')).toBe('https://dev.ghostcache.app/api');
    expect(defaultApiBaseForHost('www.ghostcache.app')).toBe('https://dev.ghostcache.app/api');
  });

  it('keeps relative API routing for local and AWS-style hosts', () => {
    expect(defaultApiBaseForHost('localhost')).toBe('/api');
    expect(defaultApiBaseForHost('aws-dev.ghostcache.app')).toBe('/api');
  });

  it('isolates the AWS CSRF cookie from the production parent-domain cookie', () => {
    expect(csrfCookieNameForHost('ghostcache.app')).toBe('csrf_token');
    expect(csrfCookieNameForHost('aws-dev.ghostcache.app')).toBe('csrf_token_aws_dev');
  });
});
