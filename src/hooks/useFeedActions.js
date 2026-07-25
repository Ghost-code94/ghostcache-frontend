// src/hooks/useFeedActions.js
import { useCallback } from 'react';
import { apiFetch } from '../utils/api';
import { resolveApiBase, resolveCsrfCookieName } from '../utils/runtimeConfig';
import { mediaJobFromPayload, waitForMediaJob } from '../utils/mediaJobs';

function isHttpUrl(u) {
  return typeof u === 'string' && /^https?:\/\//i.test(u) && u.length <= 2000;
}

// Accepts many shapes coming from apiFetch:
// - native Response (has .json/.text)
// - already-parsed object
// - JSON string
async function readJson(x) {
  try {
    if (!x) return null;
    if (typeof x?.json === 'function') {
      // native Response
      return await x.json();
    }
    if (typeof x === 'string') {
      try { return JSON.parse(x); } catch { return null; }
    }
    // already an object
    return x;
  } catch {
    return null;
  }
}

function pickUrlLike(obj) {
  return obj?.imageUrl
      ?? obj?.data?.imageUrl
      ?? obj?.payload?.imageUrl
      ?? obj?.url
      ?? obj?.href
      ?? null;
}

async function extractImageUrl(uploadResult) {
  const json = await readJson(uploadResult);
  if (json) {
    const candidate = pickUrlLike(json);
    if (isHttpUrl(candidate)) return candidate;
  }
  // give yourself maximum visibility if it fails
  // eslint-disable-next-line no-console
  return null;
}

function withMediaShapes(baseItem, { imageUrl, videoUrl, videoThumbnailUrl }) {
  const media = {
    ...(baseItem.media || {}),
    ...(imageUrl ? { imageUrl, image_url: imageUrl } : {}),
    ...(videoUrl ? { videoUrl, video_url: videoUrl } : {}),
    ...(videoThumbnailUrl ? { videoThumbnailUrl, video_thumbnail_url: videoThumbnailUrl } : {}),
  };
  return {
    ...baseItem,
    ...(imageUrl ? { imageUrl, image_url: imageUrl } : {}),
    ...(videoUrl ? { videoUrl, video_url: videoUrl } : {}),
    ...(videoThumbnailUrl ? { videoThumbnailUrl, video_thumbnail_url: videoThumbnailUrl } : {}),
    media,
  };
}

function getCookie(name) {
  const parts = document.cookie
    .split(';')
    .map((v) => v.trim())
    .filter(Boolean);
  const match = parts.find((p) => p.startsWith(`${name}=`));
  if (!match) return undefined;
  const raw = match.slice(name.length + 1);
  try {
    return decodeURIComponent(raw.replace(/\+/g, '%20'));
  } catch {
    return raw;
  }
}

function joinUrl(base, path) {
  const b = (base || '').replace(/\/+$/, '');
  const p = String(path || '').replace(/^\/+/, '');
  return `${b}/${p}`;
}

function uploadMultipartWithProgress(endpoint, formData, onProgress, idempotencyKey) {
  return new Promise((resolve, reject) => {
    const apiUrl = resolveApiBase();
    const url = joinUrl(apiUrl, endpoint);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.withCredentials = true;
    xhr.responseType = 'text';
    xhr.setRequestHeader('Accept', 'application/json, text/plain;q=0.5');
    const csrf = getCookie(resolveCsrfCookieName());
    if (csrf) xhr.setRequestHeader('X-CSRF-Token', csrf);
    if (idempotencyKey) xhr.setRequestHeader('Idempotency-Key', idempotencyKey);

    xhr.upload.onprogress = (e) => {
      if (!e.lengthComputable || !e.total) return;
      const pct = Math.max(1, Math.min(100, Math.round((e.loaded / e.total) * 100)));
      onProgress?.(pct);
    };

    xhr.onerror = () => reject(new Error('Network error during media upload.'));
    xhr.onabort = () => reject(new Error('Media upload aborted.'));
    xhr.onload = () => {
      const raw = xhr.responseText || '';
      let payload = {};
      try { payload = raw ? JSON.parse(raw) : {}; } catch {}

      if (xhr.status < 200 || xhr.status >= 300) {
        const msg = payload?.error || payload?.message || xhr.statusText || 'Upload failed.';
        reject(new Error(msg));
        return;
      }
      resolve(payload);
    };

    xhr.send(formData);
  });
}

export function useFeedActions(deps) {
  const {
    newPostContent, newPostImageFile, newPostVideoFile,
    setFeedItems, setIsPosting, setSuccessMessage, setError,
    setNewPostContent, setNewPostImageFile, setNewPostImagePreview,
    setNewPostVideoFile, setNewPostVideoPreview, user, setLiveFeedItems,
    setPostProgress, setPostPhase
  } = deps;

  const handlePostFeedItem = useCallback(async () => {
    const content = (newPostContent || '').trim();
    if (content.length < 2 && !newPostImageFile && !newPostVideoFile) {
      setError?.('Post must have at least 2 characters or include media.');
      return;
    }

    setIsPosting(true);
    setPostProgress?.(5);
    setPostPhase?.('Preparing upload...');

    let imageUrl = null;
    let videoUrl = null;
    let videoThumbnailUrl = null;
    let textOnlyTicker = null;

    try {
      // 1) Upload image
      if (newPostImageFile) {
        setPostPhase?.('Uploading image...');
        const fd = new FormData();
        fd.append('image', newPostImageFile, newPostImageFile.name || 'image.jpg');
        const upload = await uploadMultipartWithProgress('upload/post-image', fd, (p) => {
          const mapped = Math.max(8, Math.min(82, Math.round((p / 100) * 82)));
          setPostProgress?.(mapped);
        });
        imageUrl = await extractImageUrl(upload);
        if (!imageUrl) throw new Error('Upload returned no imageUrl; check server UploadResponse shape.');
      }

      // 2) Upload video (if any)
      if (newPostVideoFile) {
        setPostPhase?.('Uploading video...');
        const fd = new FormData();
        fd.append('video', newPostVideoFile, newPostVideoFile.name || 'video.mp4');
        const upload = await uploadMultipartWithProgress('upload/video', fd, (p) => {
          const mapped = Math.max(8, Math.min(80, Math.round((p / 100) * 80)));
          setPostProgress?.(mapped);
        }, globalThis.crypto?.randomUUID?.());
        const json = await readJson(upload);
        let v = json?.videoUrl ?? json?.data?.videoUrl ?? json?.url ?? json?.href ?? null;
        let t = json?.thumbnailUrl ?? json?.videoThumbnailUrl ?? json?.data?.videoThumbnailUrl ?? null;
        if (!isHttpUrl(v) && mediaJobFromPayload(json)) {
          setPostPhase?.('Processing video...');
          const completed = await waitForMediaJob(json, {
            onStatus: (job) => {
              const attempts = Number(job?.attemptCount) || 0;
              setPostPhase?.(attempts > 1 ? `Retrying video processing (${attempts})...` : 'Processing video...');
              setPostProgress?.((previous) => Math.min(96, Math.max(Number(previous) || 80, 82) + 1));
            },
          });
          v = completed.mediaUrl;
          t = completed.thumbnailUrl;
        }
        if (isHttpUrl(v)) videoUrl = v;
        if (isHttpUrl(t)) videoThumbnailUrl = t;
        if (!videoUrl || !videoThumbnailUrl) {
          throw new Error('Video processing completed without usable media URLs.');
        }
      }

      if (!newPostImageFile && !newPostVideoFile) {
        // Text-only post: animate progress while request is in flight.
        setPostPhase?.('Posting...');
        setPostProgress?.(20);
        textOnlyTicker = setInterval(() => {
          setPostProgress?.((prev) => {
            const current = Number(prev) || 20;
            return current < 70 ? current + 5 : current;
          });
        }, 220);
      }

      setPostPhase?.('Finalizing post...');
      setPostProgress?.((prev) => Math.max(Number(prev) || 0, 90));

      // 3) Build payload with only valid URLs
      const payload = {
        content,
        ...(imageUrl ? { imageUrl } : {}),
        ...(videoUrl ? { videoUrl } : {}),
        ...(videoThumbnailUrl ? { videoThumbnailUrl } : {}),
      };

      // 4) Create feed item
      const res = await apiFetch('feed', {
        method: 'POST',
        body: payload, // let apiFetch JSON-encode if that's its contract
        credentials: 'include',
        // If your apiFetch doesn't auto-JSON, do:
        // headers: { 'Content-Type': 'application/json' },
        // body: JSON.stringify(payload),
      });

      const serverItem = (await readJson(res))?.feedItem ?? res?.feedItem ?? res?.item ?? res;
      if (serverItem) {
        const merged = withMediaShapes(
          {
            ...serverItem,
            imageUrl: serverItem.imageUrl || imageUrl || null,
            videoUrl: serverItem.videoUrl || videoUrl || null,
            videoThumbnailUrl: serverItem.videoThumbnailUrl || videoThumbnailUrl || null,
          },
          {
            imageUrl: serverItem.imageUrl || imageUrl || null,
            videoUrl: serverItem.videoUrl || videoUrl || null,
            videoThumbnailUrl: serverItem.videoThumbnailUrl || videoThumbnailUrl || null,
          }
        );

        setFeedItems(prev => (prev.some(i => i.id === merged.id) ? prev : [merged, ...prev]));
        setLiveFeedItems?.(prev =>
          (prev || []).some?.(i => i.id === merged.id) ? prev : [merged, ...(prev || [])]
        );
        setSuccessMessage?.('Post created successfully!');
      }

      setPostProgress?.(100);
      setPostPhase?.('Done');

      // 5) Reset composer
      setNewPostContent('');
      setNewPostImageFile(null);
      setNewPostImagePreview(null);
      setNewPostVideoFile(null);
      setNewPostVideoPreview(null);
    } catch (err) {
      setError?.(err?.message || 'Failed to post the feed item.');
    } finally {
      if (textOnlyTicker) clearInterval(textOnlyTicker);
      setIsPosting(false);
      setTimeout(() => {
        setPostProgress?.(0);
        setPostPhase?.('');
      }, 500);
    }
  }, [
    newPostContent, newPostImageFile, newPostVideoFile,
    setFeedItems, setIsPosting, setSuccessMessage, setError,
    setNewPostContent, setNewPostImageFile, setNewPostImagePreview,
    setNewPostVideoFile, setNewPostVideoPreview, setLiveFeedItems,
    setPostProgress, setPostPhase
  ]);

  const toggleLike = useCallback(async (feedItemId, isCurrentlyLikedByUser) => {
    if (!user) { alert('You must be logged in to like posts.'); return; }
    const endpoint = `shared-feed/like/${feedItemId}`;
    const method = isCurrentlyLikedByUser ? 'DELETE' : 'POST';
    try {
      await apiFetch(endpoint, { method, credentials: 'include' });
      setFeedItems(prev => prev.map(item =>
        item.id === feedItemId
          ? { ...item,
              likedByCurrentUser: !isCurrentlyLikedByUser,
              likesCount: isCurrentlyLikedByUser ? item.likesCount - 1 : item.likesCount + 1 }
          : item
      ));
      setLiveFeedItems?.(prev => prev.map(item =>
        item.id === feedItemId
          ? { ...item,
              likedByCurrentUser: !isCurrentlyLikedByUser,
              likesCount: isCurrentlyLikedByUser ? item.likesCount - 1 : item.likesCount + 1 }
          : item
      ));
    } catch (e) {
      console.error('Error toggling like:', e);
    }
  }, [user, setFeedItems, setLiveFeedItems]);

  const handleDelete = useCallback(async (postId) => {
    const confirmDelete = window.confirm('Are you sure you want to delete this post?');
    if (!confirmDelete) return;
    try {
      await apiFetch(`posts/${postId}`, { method: 'DELETE', credentials: 'include' });
      setFeedItems(prev => prev.filter(i => i.id !== postId));
      setLiveFeedItems?.(prev => prev.filter(i => i.id !== postId));
    } catch (e) {
      alert('Failed to delete the post. Please try again.');
    }
  }, [setFeedItems, setLiveFeedItems]);

  return { handlePostFeedItem, toggleLike, handleDelete };
}
