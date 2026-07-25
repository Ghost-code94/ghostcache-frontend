import React, { useState, useEffect, useContext, useCallback, useRef } from 'react';
import { useParams, Navigate } from 'react-router-dom';
import PropTypes from 'prop-types';
import { AuthContext } from '../context/AuthContext';
import { apiFetch } from '../utils/api';
import './StoryViewer.css';

export function clampStoryIndex(index, storyCount) {
  if (!Number.isInteger(storyCount) || storyCount <= 0) return 0;
  if (!Number.isInteger(index) || index < 0) return 0;
  return Math.min(index, storyCount - 1);
}

/**
 * StoryViewer – lightweight “stories” component with auto‑advance + delete.
 * Props:
 *   id?         – userId to fetch stories for (falls back to /:id param)
 *   onDeleted   – optional callback when the last story disappears (useful to close modal)
 */
export default function StoryViewer({ id: propId, onDeleted = () => {} }) {
  const { id: paramId } = useParams();
  const userId = propId || paramId;

  const { user: currentUser } = useContext(AuthContext);
  const canDelete = currentUser && String(currentUser.id) === String(userId);

  const [stories, setStories] = useState([]);
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [mustLogin, setMustLogin] = useState(false);
  const [error, setError] = useState(null);

  const timerRef = useRef(null);

  /* ─── DELETE ─── */
  const handleDelete = async (storyId) => {
    try {
      await apiFetch(`stories/${storyId}`, { method: 'DELETE' });
      setStories((s) => s.filter((st) => st.id !== storyId));
    } catch (e) {
      alert(e.message || 'Delete failed');
    }
  };

  /* ─── Fetch stories ─── */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const resp = await apiFetch(`stories/${userId}`, { method: 'GET' });
        if (cancelled) return;
        const sorted = Array.isArray(resp.data)
          ? resp.data.sort(
              (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
            )
          : [];
        setStories(sorted);
        setIndex(0);
        try { await apiFetch('stories/markSeen', { method: 'POST', body: { targetUserId: Number(userId) } }); } catch {}
      } catch (err) {
        if (cancelled) return;
        if (err.status === 401) setMustLogin(true);
        else setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  // Deleting the last item at the current position can make the previous
  // index invalid for one render. Keep both rendering and stored state inside
  // the new collection bounds so a modal deletion can never crash the app.
  const activeIndex = clampStoryIndex(index, stories.length);
  useEffect(() => {
    setIndex((current) => clampStoryIndex(current, stories.length));
  }, [stories.length]);

  /* ─── Auto‑advance ─── */
  useEffect(() => {
    if (stories.length < 2) return; // keeps hook order stable; early return fine
    timerRef.current = setTimeout(
      () => setIndex((i) => (clampStoryIndex(i, stories.length) + 1) % stories.length),
      5000
    );
    return () => clearTimeout(timerRef.current);
  }, [activeIndex, stories.length]);

  /* ─── Navigation helpers ─── */
  const goNext = useCallback(() => {
    setIndex((i) => (
      stories.length
        ? (clampStoryIndex(i, stories.length) + 1) % stories.length
        : 0
    ));
  }, [stories.length]);
  const goPrev = useCallback(() => {
    setIndex((i) => (
      stories.length
        ? (clampStoryIndex(i, stories.length) - 1 + stories.length) % stories.length
        : 0
    ));
  }, [stories.length]);

  useEffect(() => {
    const handler = (e) => {
      if (e.key === 'ArrowRight') goNext();
      if (e.key === 'ArrowLeft') goPrev();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [goNext, goPrev]);

  /* ─── Notify parent when last story deleted ─── */
  useEffect(() => {
    if (!loading && !error && !mustLogin && stories.length === 0) {
      onDeleted();
    }
  }, [stories.length, loading, error, mustLogin, onDeleted]);

  /* ─── Render guards ─── */
  if (mustLogin) return <Navigate to="/login" replace />;
  if (loading) return <p>Loading stories…</p>;
  if (error) return <p style={{ color: 'red' }}>Error: {error}</p>;
  if (!stories.length) return <p>No stories available.</p>;

  /* ─── Current story ─── */
  const story = stories[activeIndex];
  if (!story) return <p>Story unavailable.</p>;
  const isVideo = /\.(mp4|mov|webm)$/i.test(story.mediaUrl || '');

  return (
    <div className="story-viewer">
      {isVideo ? (
        <video src={story.mediaUrl} controls autoPlay className="story-media" />
      ) : (
        <img src={story.mediaUrl} alt="story" className="story-media" />
      )}

      {canDelete && (
        <button className="delete-btn" onClick={() => handleDelete(story.id)}>
          🗑 Delete
        </button>
      )}

      <div className="progress-dots">
        {stories.map((_, i) => (
          <span
            key={i}
            className={`dot ${i === activeIndex ? 'active' : ''}`}
            onClick={() => setIndex(i)}
          />
        ))}
      </div>

      {stories.length > 1 && (
        <>
          <button className="nav prev" onClick={goPrev} aria-label="Prev">
            ‹
          </button>
          <button className="nav next" onClick={goNext} aria-label="Next">
            ›
          </button>
        </>
      )}
    </div>
  );
}

StoryViewer.propTypes = {
  id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  onDeleted: PropTypes.func,
};
