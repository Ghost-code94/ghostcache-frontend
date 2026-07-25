import React, { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Camera, Check, X, Image as ImageIcon, RotateCcw, Grid as GridIcon } from "lucide-react";
import { resolveApiBase, resolveCsrfCookieName } from "../utils/runtimeConfig";
import { mediaJobFromPayload, waitForMediaJob } from "../utils/mediaJobs";
import { uploadVideoDirect, isVideoUpload } from "../utils/directMediaUpload";
import { compressImage } from "../utils/imageCompression";
import "./UploadStory.css";

const MAX_STORY_IMAGE_BYTES = 50 * 1024 * 1024;
const MAX_STORY_VIDEO_BYTES = 200 * 1024 * 1024;
const API_SAFE_IMAGE_BYTES = 900 * 1024;

export default function UploadStory() {
  /* ───── state ───── */
  const [captured, setCaptured] = useState(null);
  const [previewURL, setPreviewURL] = useState(null);
  const [error, setError] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [uploadPhase, setUploadPhase] = useState("idle"); // idle | preparing | uploading | processing | done
  const [facing, setFacing] = useState(() => localStorage.getItem("cam-facing") || "environment");
  const [ready, setReady] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [showGrid, setShowGrid] = useState(true); // grid toggle

  /* fixed aspect (no UI) */
  const FIXED_RATIO = "9:16";

  /* ───── refs & nav ───── */
  const videoRef     = useRef(null);
  const canvasRef    = useRef(null);
  const fileInputRef = useRef(null);
  const streamRef    = useRef(null);
  const trackRef     = useRef(null);
  const containerRef = useRef(null);
  const navigate     = useNavigate();

  /* start / restart camera */
  useEffect(() => {
    let active = true;
    (async () => {
      setReady(false);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false
        });
        if (!active) { stream.getTracks().forEach(t => t.stop()); return; }
        streamRef.current = stream;
        const track = stream.getVideoTracks()[0];
        trackRef.current = track;

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        const caps = track.getCapabilities ? track.getCapabilities() : {};
        if (caps.zoom) { try { await track.applyConstraints({ advanced: [{ zoom: 1 }] }); } catch {} }

        const v = videoRef.current;
        if (v) {
          if ("requestVideoFrameCallback" in v) {
            v.requestVideoFrameCallback(() => setReady(true));
          } else {
            const onLoaded = () => { setReady(true); v.removeEventListener("loadeddata", onLoaded); };
            v.addEventListener("loadeddata", onLoaded, { once: true });
          }
        }
        setError(null);
      } catch (e) {
        console.error(e);
        setError("We couldn't access your camera. You can still choose a photo or video from your gallery.");
      }
    })();

    return () => {
      active = false;
      streamRef.current?.getTracks().forEach(t => t.stop());
      streamRef.current = null;
      trackRef.current = null;
      setReady(false);
    };
  }, [facing]);

  useEffect(() => {
    localStorage.setItem("cam-facing", facing);
  }, [facing]);

  /* block pinch/scroll zoom on the viewfinder */
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const preventAll = (e) => { e.preventDefault(); e.stopPropagation(); };
    const preventPinch = (e) => { if (e.touches && e.touches.length > 1) preventAll(e); };
    el.addEventListener("wheel", preventAll, { passive: false });
    el.addEventListener("touchstart", preventPinch, { passive: false });
    el.addEventListener("touchmove", preventPinch, { passive: false });
    el.addEventListener("gesturestart", preventAll);
    el.addEventListener("gesturechange", preventAll);
    el.addEventListener("gestureend", preventAll);
    return () => {
      el.removeEventListener("wheel", preventAll);
      el.removeEventListener("touchstart", preventPinch);
      el.removeEventListener("touchmove", preventPinch);
      el.removeEventListener("gesturestart", preventAll);
      el.removeEventListener("gesturechange", preventAll);
      el.removeEventListener("gestureend", preventAll);
    };
  }, []);

  /* helpers */
  const vibrate = (ms = 20) => ("vibrate" in navigator) && navigator.vibrate?.(ms);
  const destroyPreview = () => { if (previewURL) URL.revokeObjectURL(previewURL); setPreviewURL(null); };
  const dataURLtoFile = (dataUrl, filename) => {
    const [meta, b64] = dataUrl.split(","); const mime = meta.match(/:(.*?);/)[1];
    const bin = atob(b64); const arr = Uint8Array.from([...bin].map(c => c.charCodeAt(0)));
    return new File([arr], filename, { type: mime });
  };
  const computeCrop = (vw, vh, aspect) => {
    const [aw, ah] = aspect.split(":").map(Number); const target = aw/ah, source = vw/vh;
    if (source > target) { const cw = Math.round(vh * target); const cx = Math.round((vw - cw)/2); return { sx: cx, sy: 0, sw: cw, sh: vh }; }
    const ch = Math.round(vw / target); const cy = Math.round((vh - ch)/2); return { sx: 0, sy: cy, sw: vw, sh: ch };
  };
  const estimateSharpness = (imageData, w, h) => {
    const d = imageData.data; let sum = 0;
    for (let y = 1; y < h; y++) for (let x = 1; x < w; x++) {
      const i=(y*w+x)*4, l=0.299*d[i]+0.587*d[i+1]+0.114*d[i+2];
      const iL=(y*w+(x-1))*4, lL=0.299*d[iL]+0.587*d[iL+1]+0.114*d[iL+2];
      const iU=((y-1)*w+x)*4, lU=0.299*d[iU]+0.587*d[iU+1]+0.114*d[iU+2];
      const dx=l-lL, dy=l-lU; sum += dx*dx + dy*dy;
    }
    return sum/(w*h);
  };
  const captureIntoCanvas = (v, c) => {
    const vw = v.videoWidth || 720, vh = v.videoHeight || 1280;
    const { sx, sy, sw, sh } = computeCrop(vw, vh, FIXED_RATIO);
    c.width = sw; c.height = sh;
    const ctx = c.getContext("2d");
    if (facing === "user") { ctx.translate(c.width, 0); ctx.scale(-1, 1); }
    ctx.drawImage(v, sx, sy, sw, sh, 0, 0, c.width, c.height);
  };
  const captureOnce = async () => {
    const v = videoRef.current, c = canvasRef.current; if (!v || !c) return null;
    captureIntoCanvas(v, c);
    const file = await new Promise(resolve => {
      if (c.toBlob) c.toBlob(b => resolve(new File([b], "story.jpg", { type: "image/jpeg" })), "image/jpeg", 0.92);
      else resolve(dataURLtoFile(c.toDataURL("image/jpeg", 0.92), "story.jpg"));
    });
    const t = document.createElement("canvas"); const TW = 160, TH = Math.round((160*c.height)/c.width);
    t.width = TW; t.height = TH;
    const tctx = t.getContext("2d"); tctx.drawImage(c, 0, 0, TW, TH);
    const sharp = estimateSharpness(tctx.getImageData(0,0,TW,TH), TW, TH);
    return { file, sharp };
  };
  const setPreviewFromFile = (file) => { destroyPreview(); setCaptured(file); setPreviewURL(URL.createObjectURL(file)); };
  const getCookie = (name) => {
    const parts = document.cookie
      .split(";")
      .map((v) => v.trim())
      .filter(Boolean);
    const match = parts.find((p) => p.startsWith(`${name}=`));
    if (!match) return undefined;
    const raw = match.slice(name.length + 1);
    try {
      return decodeURIComponent(raw.replace(/\+/g, "%20"));
    } catch {
      return raw;
    }
  };
  const joinUrl = (base, path) => {
    const b = (base || "").replace(/\/+$/, "");
    const p = String(path || "").replace(/^\/+/, "");
    return `${b}/${p}`;
  };
  const uploadStoryImageWithProgress = (file) =>
    new Promise((resolve, reject) => {
      const apiUrl = resolveApiBase();
      const url = joinUrl(apiUrl, "stories");
      const xhr = new XMLHttpRequest();
      const form = new FormData();
      form.append("file", file, file.name);

      let processingTimer = null;
      const startProcessingRamp = () => {
        if (processingTimer) return;
        setUploadPhase("processing");
        setProgress((p) => Math.max(p, 90));
        processingTimer = setInterval(() => {
          setProgress((p) => (p < 98 ? p + 1 : p));
        }, 350);
      };
      const stopProcessingRamp = () => {
        if (processingTimer) {
          clearInterval(processingTimer);
          processingTimer = null;
        }
      };

      xhr.open("POST", url, true);
      xhr.withCredentials = true;
      xhr.responseType = "text";
      xhr.setRequestHeader("Accept", "application/json, text/plain;q=0.5");
      const csrf = getCookie(resolveCsrfCookieName());
      if (csrf) xhr.setRequestHeader("X-CSRF-Token", csrf);
      const idempotencyKey = globalThis.crypto?.randomUUID?.();
      if (idempotencyKey) xhr.setRequestHeader("Idempotency-Key", idempotencyKey);

      xhr.upload.onprogress = (e) => {
        if (!e.lengthComputable || !e.total) return;
        setUploadPhase("uploading");
        const pct = Math.max(1, Math.min(90, Math.round((e.loaded / e.total) * 90)));
        setProgress(pct);
      };
      xhr.upload.onloadend = () => {
        startProcessingRamp();
      };

      xhr.onerror = () => {
        stopProcessingRamp();
        reject(new Error("Network error while uploading story."));
      };
      xhr.onabort = () => {
        stopProcessingRamp();
        reject(new Error("Story upload was aborted."));
      };
      xhr.onload = () => {
        stopProcessingRamp();
        const raw = xhr.responseText || "";
        let payload = {};
        try { payload = raw ? JSON.parse(raw) : {}; } catch {}

        if (xhr.status < 200 || xhr.status >= 300) {
          const msg =
            payload?.message ||
            payload?.error ||
            xhr.statusText ||
            "Failed to upload story.";
          reject(new Error(msg));
          return;
        }

        if (mediaJobFromPayload(payload)) {
          setUploadPhase("processing");
          setProgress(90);
        } else {
          setUploadPhase("done");
          setProgress(100);
        }
        resolve(payload);
      };

      xhr.send(form);
    });
  const uploadStoryWithProgress = async (file) => {
    if (isVideoUpload(file)) {
      if (file.size > MAX_STORY_VIDEO_BYTES) {
        throw new Error("Video is too large. Maximum size is 200 MB.");
      }
      return uploadVideoDirect({
        file,
        purpose: "story_video",
        onProgress: (percent) => {
          setUploadPhase("uploading");
          setProgress(Math.max(1, Math.min(90, Math.round(percent * 0.9))));
        },
      });
    }

    if (file.size > MAX_STORY_IMAGE_BYTES) {
      throw new Error("Image is too large. Maximum size is 50 MB.");
    }
    setUploadPhase("preparing");
    const prepared = await compressImage(file, {
      maxSizeMB: 0.75,
      maxWidthOrHeight: 1920,
      initialQuality: 0.82,
      useWebWorker: true,
      fileType: "image/jpeg",
    });
    if (prepared.size > API_SAFE_IMAGE_BYTES) {
      throw new Error("The image could not be reduced enough for upload.");
    }
    return uploadStoryImageWithProgress(prepared);
  };
  const takePhoto = async () => {
    if (capturing || !ready) return;
    setCapturing(true);
    const v = videoRef.current; if ("requestVideoFrameCallback" in v) { await new Promise(r => v.requestVideoFrameCallback(() => r())); }
    vibrate(20);
    const shot = await captureOnce(); if (shot?.file) setPreviewFromFile(shot.file);
    setCapturing(false);
  };

  /* swallow any accidental clicks on the video (no tap-to-shoot) */
  const swallow = (e) => { e.preventDefault(); e.stopPropagation(); };

  /* gallery + submit */
  const openGallery = () => fileInputRef.current?.click();
  const handleFileSelect = e => { const file = e.target.files?.[0]; if (!file) return; destroyPreview(); setCaptured(file); setPreviewURL(URL.createObjectURL(file)); setError(null); };
  const handleSubmit = async () => {
    if (!captured) return;
    setProgress(1);
    setUploadPhase("uploading");
    setUploading(true);
    try {
      const admission = await uploadStoryWithProgress(captured);
      if (mediaJobFromPayload(admission)) {
        await waitForMediaJob(admission, {
          onStatus: () => {
            setUploadPhase("processing");
            setProgress((current) => Math.min(98, Math.max(current, 90) + 1));
          },
        });
        setUploadPhase("done");
        setProgress(100);
      }
      setTimeout(() => navigate("/dashboard"), 180);
    } catch (e) {
      alert(e.message);
    } finally {
      setUploading(false);
      setProgress(0);
      setUploadPhase("idle");
    }
  };

  /* cleanup preview on unmount */
  useEffect(() => () => destroyPreview(), []);

  const aspectClass = "ar-9-16";

  return (
    <div className="upload-story-page">
      {/* error fallback */}
      {error && !captured && (
        <div className="error-container card">
          <p className="error-text">{error}</p>
          <div className="error-actions">
            <button className="btn" onClick={() => setFacing(f => f)} aria-label="Retry camera">Retry</button>
            <button className="btn secondary" onClick={openGallery} aria-label="Choose from gallery">
              <ImageIcon size={18} />&nbsp;Gallery
            </button>
          </div>
          <p className="hint">Tip: On iOS Safari, check Settings → Safari → Camera “Allow”.</p>
        </div>
      )}

      <input ref={fileInputRef} type="file" accept="image/*,video/*" className="hidden-file-input" onChange={handleFileSelect} />

      {/* camera / preview */}
      {!error && (
        <div
          ref={containerRef}
          className={`video-container ${aspectClass} ${showGrid && !previewURL ? "with-grid" : ""}`}
          onWheel={(e) => e.preventDefault()}
          /* removed onClickCapture so buttons receive clicks */
        >
          {!previewURL ? (
            <>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`video-element ${facing === "user" ? "mirror" : ""} ${ready ? "is-ready" : "is-loading"}`}
                onClick={swallow}
                onDoubleClick={swallow}
                onTouchStart={(e) => { if (e.touches?.length > 1) e.preventDefault(); }}
                onTouchMove={(e) => { if (e.touches?.length > 1) e.preventDefault(); }}
              />
              {!ready && (
                <div className="loading-overlay">
                  <div className="spinner" />
                  <span>Starting camera…</span>
                </div>
              )}

              {/* ONLY Flip + Grid */}
              <div className="overlay top-right">
                <button
                  className="icon-button"
                  onClick={() => setFacing(f => (f === "environment" ? "user" : "environment"))}
                  aria-label="Flip camera"
                  title="Flip"
                >
                  <RotateCcw size={20} />
                </button>
                <button
                  className={`icon-button ${showGrid ? "active" : ""}`}
                  onClick={() => setShowGrid(v => !v)}
                  aria-label="Toggle grid"
                  title="Grid"
                >
                  <GridIcon size={20} />
                </button>
              </div>
            </>
          ) : (
            captured?.type?.startsWith?.("video/") ? (
              <video src={previewURL} controls className="captured-video" />
            ) : (
              <img src={previewURL} alt="captured preview" className="captured-preview" draggable={false} />
            )
          )}
        </div>
      )}

      {/* bottom controls (shutter + gallery) */}
      {!previewURL && !uploading && !error && (
        <div className="capture-controls glass">
          <button className="shutter-button" onClick={takePhoto} disabled={!ready || capturing} aria-label="Take photo">
            <Camera size={34} />
          </button>
          <button className="icon-button gallery-button" onClick={openGallery} aria-label="Choose from gallery">
            <ImageIcon size={24} />
          </button>
        </div>
      )}

      {previewURL && !uploading && (
        <div className="action-buttons glass">
          <button className="icon-button retake-button" onClick={() => { setCaptured(null); destroyPreview(); setReady(true); }} aria-label="Retake">
            <X size={28} />
          </button>
          <button className="icon-button use-button" onClick={handleSubmit} aria-label="Use">
            <Check size={28} />
          </button>
        </div>
      )}

      {uploading && (
        <div className="progress-container card">
          <div className="progress-bar">
            <div className="progress-bar-inner" style={{ width: `${progress}%` }} />
          </div>
          <span className="progress-phase">
            {uploadPhase === "preparing"
              ? "Preparing image..."
              : uploadPhase === "uploading"
                ? "Uploading..."
                : uploadPhase === "processing"
                  ? "Processing..."
                  : "Finalizing..."}
          </span>
          <span className="progress-text">{progress}%</span>
        </div>
      )}

      <canvas ref={canvasRef} className="hidden-canvas" />
    </div>
  );
}
