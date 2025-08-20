// src/utils/fileGuards.js
export const IMAGE_EXTS = ['png','jpg','jpeg','gif','bmp','webp','heic','heif'];
export const VIDEO_EXTS = ['mp4','mov','avi','mkv','webm','flv'];
export const MAX_IMAGE_BYTES = 50 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 200 * 1024 * 1024;

export function extOf(name = '') {
  const i = name.lastIndexOf('.');
  return i >= 0 ? name.slice(i + 1).toLowerCase() : '';
}

// Read more bytes so we can scan for 'ftyp' not only at byte 4
export async function readHeadBytes(file, n = 512) {
  const buf = await file.slice(0, n).arrayBuffer();
  return new Uint8Array(buf);
}

export function looksLikeImageMagic(head) {
  if (!head || head.length < 12) return false;
  // JPEG
  if (head[0] === 0xFF && head[1] === 0xD8) return true;
  // PNG
  if (head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4E && head[3] === 0x47) return true;
  // WEBP (RIFF....WEBP)
  if (head[0] === 0x52 && head[1] === 0x49 && head[2] === 0x46 && head[3] === 0x46 &&
      head[8] === 0x57 && head[9] === 0x45 && head[10] === 0x42 && head[11] === 0x50) return true;
  // GIF
  if (head[0] === 0x47 && head[1] === 0x49 && head[2] === 0x46) return true;
  // BMP
  if (head[0] === 0x42 && head[1] === 0x4D) return true;

  // HEIC/HEIF are ISO-BMFF containers with 'ftyp' brand like heic/heif
  // We scan the first 256 bytes for "ftyp" and a compatible image brand.
  const ascii = new TextDecoder('ascii').decode(head.slice(0, 256));
  if (ascii.includes('ftypheic') || ascii.includes('ftypheif') ||
      ascii.includes('ftypmif1') || ascii.includes('ftypavif')) {
    return true;
  }
  return false;
}

export function looksLikeVideoMagic(head) {
  if (!head || head.length < 12) return false;

  // EBML signature for mkv/webm at the start
  if (head[0] === 0x1A && head[1] === 0x45 && head[2] === 0xDF && head[3] === 0xA3) return true;

  // MP4/MOV family: look for 'ftyp' anywhere in first 256 bytes
  const windowLen = Math.min(256, head.length);
  for (let i = 0; i <= windowLen - 4; i++) {
    if (head[i] === 0x66 && head[i+1] === 0x74 && head[i+2] === 0x79 && head[i+3] === 0x70) {
      return true;
    }
  }

  // We don’t hard-check AVI/WMV/FLV magic here; extension/MIME will cover those.
  return false;
}

export function revokeIfUrl(u) { try { u && URL.revokeObjectURL(u); } catch (_) {} }

export async function getImageDimensions(fileOrBlob) {
  const url = URL.createObjectURL(fileOrBlob);
  try {
    const img = new Image();
    const p = new Promise((res, rej) => {
      img.onload = () => res({ width: img.naturalWidth, height: img.naturalHeight });
      img.onerror = rej;
    });
    img.src = url;
    return await p;
  } finally { URL.revokeObjectURL(url); }
}

export async function getVideoDuration(fileOrBlob) {
  const url = URL.createObjectURL(fileOrBlob);
  try {
    const video = document.createElement('video');
    video.preload = 'metadata';
    const p = new Promise((res, rej) => {
      video.onloadedmetadata = () => res(video.duration || 0);
      video.onerror = rej;
    });
    video.src = url;
    return await p;
  } finally { URL.revokeObjectURL(url); }
}

export async function maybeConvertHeicToJpeg(file) {
  try {
    if (typeof window !== 'undefined' && window.heic2any) {
      const blob = await window.heic2any({ blob: file, toType: 'image/jpeg', quality: 0.9 });
      return blob instanceof Blob
        ? new File([blob], file.name.replace(/\.(heic|heif)$/i, '.jpg'), { type: 'image/jpeg' })
        : file;
    }
  } catch (e) {
    console.warn('HEIC conversion failed, using original:', e);
  }
  return file;
}
