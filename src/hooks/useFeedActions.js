// src/hooks/useFeedActions.js
import { useCallback } from 'react';
import { apiFetch } from '../utils/api';
import { mediaJobFromPayload, waitForMediaJob } from '../utils/mediaJobs';
import { uploadImageDirect, uploadVideoDirect } from '../utils/directMediaUpload';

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
        const admission = await uploadImageDirect({
          file: newPostImageFile,
          purpose: 'feed_image',
          onProgress: (percent) => {
            const mapped = Math.max(8, Math.min(80, Math.round((percent / 100) * 80)));
            setPostProgress?.(mapped);
          },
        });
        setPostPhase?.('Processing image...');
        const completed = await waitForMediaJob(admission, {
          onStatus: (job) => {
            const attempts = Number(job?.attemptCount) || 0;
            setPostPhase?.(attempts > 1 ? `Retrying image processing (${attempts})...` : 'Processing image...');
            setPostProgress?.((previous) => Math.min(96, Math.max(Number(previous) || 80, 82) + 1));
          },
        });
        imageUrl = completed?.mediaUrl;
        if (!isHttpUrl(imageUrl)) {
          throw new Error('Image processing completed without a usable media URL.');
        }
      }

      // 2) Upload video (if any)
      if (newPostVideoFile) {
        setPostPhase?.('Uploading video...');
        const upload = await uploadVideoDirect({
          file: newPostVideoFile,
          purpose: 'feed_video',
          onProgress: (p) => {
          const mapped = Math.max(8, Math.min(80, Math.round((p / 100) * 80)));
          setPostProgress?.(mapped);
          },
        });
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
