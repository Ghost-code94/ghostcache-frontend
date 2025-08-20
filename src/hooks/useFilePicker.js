// src/hooks/useFilePicker.js
import {
    IMAGE_EXTS, VIDEO_EXTS, MAX_IMAGE_BYTES, MAX_VIDEO_BYTES,
    extOf, readHeadBytes, looksLikeImageMagic, looksLikeVideoMagic,
    revokeIfUrl, getImageDimensions, getVideoDuration, maybeConvertHeicToJpeg
  } from '../utils/fileGuards';
  import { compressImage } from '../utils/imageCompression';
  import { useCallback } from 'react';
  
  export function useFilePicker(state) {
    const {
      newPostImagePreview, newPostVideoPreview,
      setNewPostImageFile, setNewPostImagePreview,
      setNewPostVideoFile, setNewPostVideoPreview
    } = state;
  
    const handleFileChange = useCallback(async (event) => {
      const file = event.target.files?.[0];
      if (!file) return;
  
      revokeIfUrl(newPostImagePreview);
      revokeIfUrl(newPostVideoPreview);
  
      const ext = extOf(file.name);
      const head = await readHeadBytes(file);
  
      const mimeSaysImage = file.type?.startsWith('image/');
      const mimeSaysVideo = file.type?.startsWith('video/');
  
      const magicSaysImage = looksLikeImageMagic(head);
      const magicSaysVideo = looksLikeVideoMagic(head);
  
      const extSaysImage = IMAGE_EXTS.includes(ext);
      const extSaysVideo = VIDEO_EXTS.includes(ext);
  
      // Aggregate detectors
      let appearsImage = mimeSaysImage || magicSaysImage || extSaysImage;
      let appearsVideo = mimeSaysVideo || magicSaysVideo || extSaysVideo;
  
      // Size gates
      if (appearsImage && file.size > MAX_IMAGE_BYTES) { alert('Image is too large. Max 50 MB.'); return; }
      if (appearsVideo && file.size > MAX_VIDEO_BYTES) { alert('Video is too large. Max 200 MB.'); return; }
  
      // Tie-breaker: if both claim true (ISO-BMFF/ftyp can look like both), prefer MIME → extension → magic
      if (appearsImage && appearsVideo) {
        if (mimeSaysImage && !mimeSaysVideo) { appearsVideo = false; }
        else if (mimeSaysVideo && !mimeSaysImage) { appearsImage = false; }
        else if (extSaysImage && !extSaysVideo) { appearsVideo = false; }
        else if (extSaysVideo && !extSaysImage) { appearsImage = false; }
        else {
          // Last resort: probe as video. If it loads metadata, it's a video; else treat as image.
          try {
            const dur = await getVideoDuration(file);
            if (dur && isFinite(dur) && dur > 0) {
              appearsImage = false;
              appearsVideo = true;
            } else {
              appearsImage = true;
              appearsVideo = false;
            }
          } catch {
            // Couldn’t load as video → assume image
            appearsImage = true;
            appearsVideo = false;
          }
        }
      }
  
      if (appearsImage && !appearsVideo) {
        try {
          let working = file;
          if (ext === 'heic' || ext === 'heif') working = await maybeConvertHeicToJpeg(file);
  
          const { width, height } = await getImageDimensions(working);
          if (width > 12000 || height > 12000) { alert('Image dimensions too large.'); return; }
  
          const compressedFile = await compressImage(working, {
            maxSizeMB: 1,
            maxWidthOrHeight: 1920,
            useWebWorker: true,
            fileType: working.type === 'image/png' ? 'image/png' : 'image/jpeg',
          });
  
          if (compressedFile.size > MAX_IMAGE_BYTES) { alert('Compressed image still too large.'); return; }
  
          setNewPostImageFile(compressedFile);
          setNewPostImagePreview(URL.createObjectURL(compressedFile));
          setNewPostVideoFile(null);
          setNewPostVideoPreview(null);
        } catch (err) {
          console.error('Image prepare failed:', err);
          alert('Failed to prepare the image. Try a different file.');
        }
        return;
      }
  
      if (appearsVideo && !appearsImage) {
        try {
          // Optional policy: duration cap
          const durationSec = await getVideoDuration(file);
          const MAX_DURATION_SEC = 10 * 60;
          if (durationSec && durationSec > MAX_DURATION_SEC) { alert('Video is too long. Max 10 minutes.'); return; }
  
          setNewPostVideoFile(file);
          setNewPostVideoPreview(URL.createObjectURL(file));
          setNewPostImageFile(null);
          setNewPostImagePreview(null);
        } catch (err) {
          console.error('Video inspect failed:', err);
          alert('Failed to read the video. Try a different file.');
        }
        return;
      }
  
      // Still ambiguous: rely on MIME as final fallbacks
      if (mimeSaysVideo) {
        setNewPostVideoFile(file);
        setNewPostVideoPreview(URL.createObjectURL(file));
        setNewPostImageFile(null);
        setNewPostImagePreview(null);
        return;
      }
      if (mimeSaysImage) {
        setNewPostImageFile(file);
        setNewPostImagePreview(URL.createObjectURL(file));
        setNewPostVideoFile(null);
        setNewPostVideoPreview(null);
        return;
      }
  
      alert(`Unsupported file type. Allowed types: ${[...IMAGE_EXTS, ...VIDEO_EXTS].join(', ')}.`);
    }, [
      newPostImagePreview, newPostVideoPreview,
      setNewPostImageFile, setNewPostImagePreview,
      setNewPostVideoFile, setNewPostVideoPreview
    ]);
  
    const handleRemoveFile = useCallback((type) => {
      if (type === 'image' && newPostImagePreview) {
        URL.revokeObjectURL(newPostImagePreview);
        setNewPostImageFile(null);
        setNewPostImagePreview(null);
      } else if (type === 'video' && newPostVideoPreview) {
        URL.revokeObjectURL(newPostVideoPreview);
        setNewPostVideoFile(null);
        setNewPostVideoPreview(null);
      }
    }, [
      newPostImagePreview, newPostVideoPreview,
      setNewPostImageFile, setNewPostImagePreview,
      setNewPostVideoFile, setNewPostVideoPreview
    ]);
  
    return { handleFileChange, handleRemoveFile };
  }
  