// src/hooks/useFeedActions.js
import { useCallback } from 'react';
import { apiFetch } from '../utils/api';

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

export function useFeedActions(deps) {
  const {
    newPostContent, newPostImageFile, newPostVideoFile,
    setFeedItems, setIsPosting, setSuccessMessage, setError,
    setNewPostContent, setNewPostImageFile, setNewPostImagePreview,
    setNewPostVideoFile, setNewPostVideoPreview, user, setLiveFeedItems
  } = deps;

  const handlePostFeedItem = useCallback(async () => {
    const content = (newPostContent || '').trim();
    if (content.length < 2 && !newPostImageFile && !newPostVideoFile) {
      setError?.('Post must have at least 2 characters or include media.');
      return;
    }

    setIsPosting(true);

    let imageUrl = null;
    let videoUrl = null;
    let videoThumbnailUrl = null;

    try {
      // 1) Upload image
      if (newPostImageFile) {
        const fd = new FormData();
        fd.append('image', newPostImageFile, newPostImageFile.name || 'image.jpg');
        const upload = await apiFetch('upload/post-image', {
          method: 'POST',
          body: fd,
          credentials: 'include',
        });
        imageUrl = await extractImageUrl(upload);
        if (!imageUrl) throw new Error('Upload returned no imageUrl; check server UploadResponse shape.');
      }

      // 2) Upload video (if any)
      if (newPostVideoFile) {
        const fd = new FormData();
        fd.append('video', newPostVideoFile, newPostVideoFile.name || 'video.mp4');
        const upload = await apiFetch('upload/video', {
          method: 'POST',
          body: fd,
          credentials: 'include',
        });
        const json = await readJson(upload);
        const v = json?.videoUrl ?? json?.data?.videoUrl ?? json?.url ?? json?.href ?? null;
        const t = json?.thumbnailUrl ?? json?.videoThumbnailUrl ?? json?.data?.videoThumbnailUrl ?? null;
        if (isHttpUrl(v)) videoUrl = v;
        if (isHttpUrl(t)) videoThumbnailUrl = t;
      }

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

      // 5) Reset composer
      setNewPostContent('');
      setNewPostImageFile(null);
      setNewPostImagePreview(null);
      setNewPostVideoFile(null);
      setNewPostVideoPreview(null);
    } catch (err) {
      setError?.(err?.message || 'Failed to post the feed item.');
    } finally {
      setIsPosting(false);
    }
  }, [
    newPostContent, newPostImageFile, newPostVideoFile,
    setFeedItems, setIsPosting, setSuccessMessage, setError,
    setNewPostContent, setNewPostImageFile, setNewPostImagePreview,
    setNewPostVideoFile, setNewPostVideoPreview, setLiveFeedItems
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
