import { describe, expect, it } from 'vitest';
import { isRetryableMediaJobStatusError, mediaJobFromPayload } from '../mediaJobs';

describe('mediaJobFromPayload', () => {
  it('unwraps API response envelopes', () => {
    expect(
      mediaJobFromPayload({
        data: { jobId: 'job-1', status: 'queued' },
      })
    ).toEqual({ jobId: 'job-1', status: 'queued' });
  });

  it('accepts websocket job payloads', () => {
    expect(
      mediaJobFromPayload({ jobId: 'job-2', status: 'ready' })
    ).toEqual({ jobId: 'job-2', status: 'ready' });
  });

  it('does not confuse a legacy synchronous upload with a job', () => {
    expect(
      mediaJobFromPayload({ videoUrl: 'https://example.test/video.mp4' })
    ).toBeNull();
  });
});

describe('isRetryableMediaJobStatusError', () => {
  it('retries network, throttling, and server failures', () => {
    expect(isRetryableMediaJobStatusError(new TypeError('network failed'))).toBe(true);
    expect(isRetryableMediaJobStatusError({ status: 429 })).toBe(true);
    expect(isRetryableMediaJobStatusError({ status: 503 })).toBe(true);
  });

  it('does not hide authorization, missing-job, or abort failures', () => {
    expect(isRetryableMediaJobStatusError({ status: 401 })).toBe(false);
    expect(isRetryableMediaJobStatusError({ status: 404 })).toBe(false);
    expect(isRetryableMediaJobStatusError({ name: 'AbortError' })).toBe(false);
  });
});
