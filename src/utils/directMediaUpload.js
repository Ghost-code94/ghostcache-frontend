import { apiFetch } from './api';

const DIRECT_VIDEO_PURPOSES = new Set(['feed_video', 'story_video']);
const VIDEO_CONTENT_TYPE_BY_EXTENSION = {
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  flv: 'video/x-flv',
  wmv: 'video/x-ms-wmv',
};
const VIDEO_CONTENT_TYPE_ALIASES = {
  'video/mov': 'video/quicktime',
  'video/avi': 'video/x-msvideo',
  'video/msvideo': 'video/x-msvideo',
  'video/mkv': 'video/x-matroska',
  'video/matroska': 'video/x-matroska',
  'video/flv': 'video/x-flv',
  'video/wmv': 'video/x-ms-wmv',
};
const DIRECT_VIDEO_CONTENT_TYPES = new Set(Object.values(VIDEO_CONTENT_TYPE_BY_EXTENSION));

function payloadData(payload) {
  return payload?.data && typeof payload.data === 'object' ? payload.data : payload;
}

function uploadFileToStorage(grant, file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(grant.uploadMethod || 'PUT', grant.uploadUrl, true);
    xhr.withCredentials = false;

    Object.entries(grant.uploadHeaders || {}).forEach(([name, value]) => {
      if (value == null || /^(host|content-length)$/i.test(name)) return;
      xhr.setRequestHeader(name, String(value));
    });

    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable || !event.total) return;
      const percent = Math.max(1, Math.min(100, Math.round((event.loaded / event.total) * 100)));
      onProgress?.(percent);
    };
    xhr.onerror = () => reject(new Error('Network error while uploading media to storage.'));
    xhr.onabort = () => reject(new Error('Media upload was canceled.'));
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve();
        return;
      }
      reject(new Error(`Storage upload failed (${xhr.status || 'network error'}).`));
    };

    xhr.send(file);
  });
}

function videoContentType(file) {
  const declared = String(file?.type || '').split(';')[0].trim().toLowerCase();
  const normalizedDeclared = VIDEO_CONTENT_TYPE_ALIASES[declared] || declared;
  if (DIRECT_VIDEO_CONTENT_TYPES.has(normalizedDeclared)) return normalizedDeclared;
  const extension = String(file?.name || '').split('.').pop().toLowerCase();
  return VIDEO_CONTENT_TYPE_BY_EXTENSION[extension] || normalizedDeclared || 'application/octet-stream';
}

export async function uploadVideoDirect({
  file,
  purpose,
  idempotencyKey = globalThis.crypto?.randomUUID?.(),
  onProgress,
}) {
  if (!(file instanceof Blob) || file.size <= 0) {
    throw new Error('Please select a non-empty video file.');
  }
  if (!DIRECT_VIDEO_PURPOSES.has(purpose)) {
    throw new Error('Unsupported video upload purpose.');
  }

  const headers = idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {};
  const started = await apiFetch('media/uploads', {
    method: 'POST',
    headers,
    json: {
      purpose,
      contentType: videoContentType(file),
      sizeBytes: file.size,
    },
  });
  const grant = payloadData(started);
  if (!grant?.uploadUrl || !grant?.sourceBlobName || !grant?.uploadId) {
    throw new Error('The API did not return a usable media upload grant.');
  }

  await uploadFileToStorage(grant, file, onProgress);

  const completeEndpoint =
    grant.completeEndpoint ||
    String(grant.completePath || '')
      .replace(/^https?:\/\/[^/]+/i, '')
      .replace(/^\/?api\//i, '');
  if (!completeEndpoint) {
    throw new Error('The API did not return a media completion endpoint.');
  }

  return apiFetch(completeEndpoint, {
    method: 'POST',
    headers,
    json: {
      purpose,
      sourceBlobName: grant.sourceBlobName,
    },
  });
}

export function isVideoUpload(file) {
  if (!file) return false;
  if (String(file.type || '').toLowerCase().startsWith('video/')) return true;
  return /\.(mp4|mov|avi|mkv|webm|flv|wmv)$/i.test(String(file.name || ''));
}
