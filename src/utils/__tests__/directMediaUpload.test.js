// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../api';
import {
  isImageUpload,
  isVideoUpload,
  uploadImageDirect,
  uploadVideoDirect,
} from '../directMediaUpload';

vi.mock('../api', () => ({
  apiFetch: vi.fn(),
}));

class SuccessfulUploadRequest {
  static instances = [];

  constructor() {
    this.headers = {};
    this.upload = {};
    this.status = 201;
    SuccessfulUploadRequest.instances.push(this);
  }

  open(method, url) {
    this.method = method;
    this.url = url;
  }

  setRequestHeader(name, value) {
    this.headers[name] = value;
  }

  send(file) {
    this.file = file;
    this.upload.onprogress?.({ lengthComputable: true, loaded: file.size, total: file.size });
    this.onload?.();
  }
}

describe('direct media uploads', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    SuccessfulUploadRequest.instances = [];
    globalThis.XMLHttpRequest = SuccessfulUploadRequest;
  });

  it('recognizes videos by MIME or extension', () => {
    expect(isVideoUpload(new File(['x'], 'clip.bin', { type: 'video/mp4' }))).toBe(true);
    expect(isVideoUpload(new File(['x'], 'clip.mov', { type: '' }))).toBe(true);
    expect(isVideoUpload(new File(['x'], 'photo.jpg', { type: 'image/jpeg' }))).toBe(false);
  });

  it('recognizes images by MIME or extension', () => {
    expect(isImageUpload(new File(['x'], 'photo.bin', { type: 'image/jpeg' }))).toBe(true);
    expect(isImageUpload(new File(['x'], 'photo.heic', { type: '' }))).toBe(true);
    expect(isImageUpload(new File(['x'], 'clip.mp4', { type: 'video/mp4' }))).toBe(false);
  });

  it('uploads directly to storage before completing API admission', async () => {
    apiFetch
      .mockResolvedValueOnce({
        data: {
          uploadId: '8c6f919e-ef48-45cb-95a8-3b854ca8e62b',
          sourceBlobName: 'media-staging/13/8c6f919e-ef48-45cb-95a8-3b854ca8e62b.mp4',
          uploadUrl: 'https://storage.example/object?signature=redacted',
          uploadMethod: 'PUT',
          uploadHeaders: {
            'Content-Type': 'video/mp4',
            Host: 'must-not-be-forwarded',
          },
          completeEndpoint: 'media/uploads/8c6f919e-ef48-45cb-95a8-3b854ca8e62b/complete',
        },
      })
      .mockResolvedValueOnce({
        data: {
          jobId: '8c6f919e-ef48-45cb-95a8-3b854ca8e62b',
          status: 'queued',
        },
      });
    const file = new File(['video-bytes'], 'clip.mp4', { type: 'video/mp4' });
    const progress = vi.fn();

    const admission = await uploadVideoDirect({
      file,
      purpose: 'feed_video',
      idempotencyKey: 'feed-video-attempt',
      onProgress: progress,
    });

    expect(apiFetch).toHaveBeenNthCalledWith(
      1,
      'media/uploads',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Idempotency-Key': 'feed-video-attempt' },
        json: {
          purpose: 'feed_video',
          contentType: 'video/mp4',
          sizeBytes: file.size,
        },
      })
    );
    expect(SuccessfulUploadRequest.instances[0]).toMatchObject({
      method: 'PUT',
      url: 'https://storage.example/object?signature=redacted',
      headers: { 'Content-Type': 'video/mp4' },
      file,
    });
    expect(apiFetch).toHaveBeenNthCalledWith(
      2,
      'media/uploads/8c6f919e-ef48-45cb-95a8-3b854ca8e62b/complete',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Idempotency-Key': 'feed-video-attempt' },
      })
    );
    expect(progress).toHaveBeenCalledWith(100);
    expect(admission.data.status).toBe('queued');
  });

  it('normalizes browser video MIME aliases before requesting a grant', async () => {
    apiFetch
      .mockResolvedValueOnce({
        data: {
          uploadId: 'a1c57371-a0aa-435f-a4ee-d5550f7351ac',
          sourceBlobName: 'media-staging/13/a1c57371-a0aa-435f-a4ee-d5550f7351ac.avi',
          uploadUrl: 'https://storage.example/object?signature=redacted',
          uploadHeaders: { 'Content-Type': 'video/x-msvideo' },
          completeEndpoint: 'media/uploads/a1c57371-a0aa-435f-a4ee-d5550f7351ac/complete',
        },
      })
      .mockResolvedValueOnce({ data: { status: 'queued' } });
    const file = new File(['video-bytes'], 'clip.avi', { type: 'video/avi' });

    await uploadVideoDirect({
      file,
      purpose: 'feed_video',
      idempotencyKey: 'aliased-video-attempt',
    });

    expect(apiFetch).toHaveBeenNthCalledWith(
      1,
      'media/uploads',
      expect.objectContaining({
        json: expect.objectContaining({ contentType: 'video/x-msvideo' }),
      })
    );
  });

  it('uses the same direct admission protocol for queue-driven images', async () => {
    const uploadId = 'bc8c494b-6288-453b-9a7d-cf46551655c9';
    apiFetch
      .mockResolvedValueOnce({
        data: {
          uploadId,
          sourceBlobName: `media-staging/13/${uploadId}.jpg`,
          uploadUrl: 'https://storage.example/image?signature=redacted',
          uploadHeaders: { 'Content-Type': 'image/jpeg' },
          completeEndpoint: `media/uploads/${uploadId}/complete`,
        },
      })
      .mockResolvedValueOnce({ data: { jobId: uploadId, status: 'queued' } });
    const file = new File(['image-bytes'], 'avatar.jpg', { type: 'image/jpg' });

    await uploadImageDirect({
      file,
      purpose: 'avatar',
      idempotencyKey: 'avatar-attempt',
    });

    expect(apiFetch).toHaveBeenNthCalledWith(
      1,
      'media/uploads',
      expect.objectContaining({
        json: {
          purpose: 'avatar',
          contentType: 'image/jpeg',
          sizeBytes: file.size,
        },
      })
    );
    expect(apiFetch).toHaveBeenNthCalledWith(
      2,
      `media/uploads/${uploadId}/complete`,
      expect.objectContaining({
        json: {
          purpose: 'avatar',
          sourceBlobName: `media-staging/13/${uploadId}.jpg`,
        },
      })
    );
  });
});
