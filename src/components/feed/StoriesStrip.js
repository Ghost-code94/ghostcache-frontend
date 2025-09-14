// src/components/livefeed/StoriesStrip.jsx
import React, { useEffect, useMemo, useState, useCallback, useContext } from 'react';
import PropTypes from 'prop-types';
import { createPortal } from 'react-dom';
import StoryViewer from '../../pages/StoryViewer';
import { useAcceptedConnections } from '../../pages/accepted-connections/useAcceptedConnections';
import { apiFetch } from '../../utils/api';
import { WebSocketContext } from '../../context/WebSocketContext';
import './StoriesStrip.css';


/**
 * Backend expectation (adjust if your API differs):
 * POST /stories/summary
 * body: { userIds: number[] }
 * returns: {
 *   summaries: Array<{
 *     userId: number|string,
 *     hasActive: boolean,
 *     latestAt?: string,      // ISO when last active story posted
 *     seen?: boolean          // whether current user already viewed all active stories
 *   }>
 * }
 *
 * If you don’t have this yet, see notes at the bottom for a simple server shape.
 */

export default function StoriesStrip() {
  const { cacheBustValues } = useContext(WebSocketContext);
  const { connections, isLoading } = useAcceptedConnections();
  const [summaries, setSummaries] = useState([]);
  const [openUserId, setOpenUserId] = useState(null);

  const fetchSummaries = useCallback(async (ids) => {
    if (!ids.length) { setSummaries([]); return; }
    try {
      const resp = await apiFetch('stories/summary', {
        method: 'POST',
        body: { userIds: ids.map(Number) }
      });
      setSummaries(resp.summaries || []);
    } catch (e) {
      console.error('stories/summary failed:', e);
      setSummaries([]);
    }
  }, []);

  useEffect(() => {
    const ids = (connections || []).map(c => Number(c.id)).filter(Boolean);
    fetchSummaries(ids);
  }, [connections, fetchSummaries]);

  const items = useMemo(() => {
    const byId = Object.fromEntries((summaries || []).map(s => [String(s.userId), s]));
    const merged = (connections || []).map(c => {
      const s = byId[String(c.id)] || {};
      const userIdStr = String(c.id);
      const baseUrl = c.avatarUrl || c.photoUrl || '/default-avatar.jpg';
      const bust = cacheBustValues?.[userIdStr] ? (baseUrl.includes('?') ? '&' : '?') + `cacheBust=${cacheBustValues[userIdStr]}` : '';
      return {
        id: c.id,
        name: c.name || c.displayName || c.username || 'Unknown',
        avatar: baseUrl + bust,
        hasActive: !!s.hasActive,
        latestAt: s.latestAt ? new Date(s.latestAt) : null,
        seen: !!s.seen
      };
    });

    // Sort: active first (unseen first), then by latestAt desc, then name
    return merged.sort((a, b) => {
      if (a.hasActive !== b.hasActive) return a.hasActive ? -1 : 1;
      if (a.hasActive && b.hasActive) {
        if (a.seen !== b.seen) return a.seen ? 1 : -1; // unseen first
        if (a.latestAt && b.latestAt) return b.latestAt - a.latestAt;
        if (a.latestAt || b.latestAt) return a.latestAt ? -1 : 1;
      }
      return (a.name || '').localeCompare(b.name || '');
    });
  }, [connections, summaries, cacheBustValues]);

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
              className={`story-pill ${u.hasActive ? (u.seen ? 'seen' : 'unseen') : 'inactive'}`}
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
