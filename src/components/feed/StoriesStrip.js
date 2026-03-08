// src/components/livefeed/StoriesStrip.jsx
import React, { useEffect, useMemo, useState, useCallback, useContext } from 'react';
import PropTypes from 'prop-types';
import { createPortal } from 'react-dom';
import StoryViewer from '../../pages/StoryViewer';
import { useAcceptedConnections } from '../../pages/accepted-connections/useAcceptedConnections';
import { apiFetch } from '../../utils/api';
import { AuthContext } from '../../context/AuthContext';
import { WebSocketContext } from '../../context/WebSocketContext';
import './StoriesStrip.css';

/**
 * Backend expectation:
 * POST stories/summary
 * body: { userIds: number[] }
 * response (either):
 *   { summaries: [...] }
 * or ApiResponse-wrapped:
 *   { data: { summaries: [...] } }
 */

export default function StoriesStrip() {
  const { user } = useContext(AuthContext);
  const { cacheBustValues } = useContext(WebSocketContext);
  const { connections, isLoading } = useAcceptedConnections();
  const [summaries, setSummaries] = useState([]);
  const [openUserId, setOpenUserId] = useState(null);

  const fetchSummariesFallback = useCallback(async (ids) => {
    const rows = await Promise.all(
      ids.map(async (id) => {
        try {
          const resp = await apiFetch(`stories/${id}`, { method: 'GET' });
          const stories = Array.isArray(resp?.data) ? resp.data : [];
          if (!stories.length) {
            return { userId: Number(id), hasActive: false, latestAt: null, seen: true };
          }
          const latest = stories
            .map((s) => s?.createdAt)
            .filter(Boolean)
            .sort()
            .pop() || null;
          return { userId: Number(id), hasActive: true, latestAt: latest, seen: false };
        } catch {
          return { userId: Number(id), hasActive: false, latestAt: null, seen: true };
        }
      })
    );
    setSummaries(rows);
  }, []);

  const fetchSummaries = useCallback(async (ids) => {
    if (!ids?.length) { setSummaries([]); return; }
    try {
      const resp = await apiFetch('stories/summary', {
        method: 'POST',
        body: { userIds: ids.map(Number) }
      });
      // be flexible with ApiResponse vs raw object
      const data = resp?.summaries || resp?.data?.summaries || [];
      if (Array.isArray(data) && data.length > 0) {
        setSummaries(data);
        return;
      }
      await fetchSummariesFallback(ids);
    } catch (e) {
      console.error('stories/summary failed:', e);
      await fetchSummariesFallback(ids);
    }
  }, [fetchSummariesFallback]);

  useEffect(() => {
    const ids = [
      ...(connections || []).map(c => Number(c.id)),
      Number(user?.id || 0),
    ].filter(Boolean);
    if (ids.length) fetchSummaries(ids);
    else setSummaries([]);
  }, [connections, user?.id, fetchSummaries]);

  const items = useMemo(() => {
    const byId = Object.fromEntries((summaries || []).map(s => [String(s.userId), s]));
    const basePeople = [
      ...(connections || []),
      ...(user?.id ? [{
        id: user.id,
        name: user.name || user.displayName || user.username || 'You',
        avatarUrl: user.avatarUrl || '/default-avatar.jpg',
      }] : []),
    ];
    const dedupPeople = Array.from(
      new Map(basePeople.map((p) => [String(p.id), p])).values()
    );
    const merged = dedupPeople.map(c => {
      const s = byId[String(c.id)] || {};
      const userIdStr = String(c.id);
      const baseUrl = c.avatarUrl || c.photoUrl || '/default-avatar.jpg';
      const bust = cacheBustValues?.[userIdStr]
        ? (baseUrl.includes('?') ? '&' : '?') + `cacheBust=${cacheBustValues[userIdStr]}`
        : '';
      return {
        id: c.id,
        name: c.name || c.displayName || c.username || 'Unknown',
        avatar: baseUrl + bust,
        hasActive: !!s.hasActive,
        latestAt: s.latestAt ? new Date(s.latestAt) : null,
        seen: !!s.seen
      };
    });

    // Only users with active stories; sort: unseen first → newest first → name
    return merged
      .filter(u => u.hasActive)
      .sort((a, b) => {
        if (a.seen !== b.seen) return a.seen ? 1 : -1;
        if (a.latestAt && b.latestAt) return b.latestAt - a.latestAt;
        if (a.latestAt || b.latestAt) return a.latestAt ? -1 : 1;
        return (a.name || '').localeCompare(b.name || '');
      });
  }, [connections, user, summaries, cacheBustValues]);

  // Skeleton while loading connections (nice UX)
  if (isLoading) {
    return (
      <div className="stories-strip">
        <div className="stories-title">Stories</div>
        <div className="stories-rail skeleton">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="story-pill skeleton-pill" />
          ))}
        </div>
      </div>
    );
  }

  // If no active stories, hide the whole strip
  if (!items.length) return null;

  return (
    <>
      <div className="stories-strip">
        <div className="stories-title">Stories</div>
        <div className="stories-rail" role="list">
          {items.map(u => (
            <button
              key={u.id}
              role="listitem"
              className={`story-pill ${u.seen ? 'seen' : 'unseen'}`}
              onClick={() => setOpenUserId(u.id)}
              title={u.name}
              aria-label={`Open ${u.name}'s stories`}
            >
              <div className="ring">
                <img src={u.avatar} alt={u.name} />
              </div>
              <span className="name" aria-hidden>{u.name}</span>
            </button>
          ))}
        </div>
      </div>

      {openUserId != null && (
        <StoriesModal onClose={() => setOpenUserId(null)}>
          <StoryViewer id={openUserId} onDeleted={() => setOpenUserId(null)} />
        </StoriesModal>
      )}
    </>
  );
}

StoriesStrip.propTypes = {};

function StoriesModal({ children, onClose }) {
  return createPortal(
    <div className="stories-modal" role="dialog" aria-modal="true">
      <button className="stories-modal-close" onClick={onClose} aria-label="Close">✕</button>
      <div className="stories-modal-body">{children}</div>
      <div className="stories-modal-backdrop" onClick={onClose} />
    </div>,
    document.body
  );
}
StoriesModal.propTypes = {
  children: PropTypes.node,
  onClose: PropTypes.func.isRequired
};
