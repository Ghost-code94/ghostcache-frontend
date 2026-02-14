// src/components/CommentSection.js
import React, { useEffect, useMemo, useState, useCallback } from 'react';
import PropTypes from 'prop-types';
import './CommentSection.css';
import { motion, AnimatePresence } from 'framer-motion';
import { apiFetch } from '../../utils/api';

function CommentSection({ feedItemId, visibleCommentsCount, setVisibleCommentsCount }) {
  const [comments, setComments] = useState([]);
  const [newComment, setNewComment] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isPosting, setIsPosting] = useState(false);
  const [error, setError] = useState(null);

  const hasMoreComments = visibleCommentsCount < comments.length;

  const safeErrorMessage = useMemo(() => {
    if (!error) return null;
    if (typeof error === 'string') return error;
    return error?.message || 'Something went wrong.';
  }, [error]);

  const fetchComments = useCallback(async () => {
    if (!feedItemId) return;
    setIsLoading(true);
    setError(null);

    try {
      const data = await apiFetch(`shared-feed/${feedItemId}/comments`, { method: 'GET' });

      if (Array.isArray(data)) {
        setComments(data);
      } else {
        console.warn('Unexpected data format for comments:', data);
        setComments([]);
      }
    } catch (err) {
      console.error('Error fetching comments:', err);
      setError(err?.message || 'Failed to load comments');
      setComments([]);
    } finally {
      setIsLoading(false);
    }
  }, [feedItemId]);

  useEffect(() => {
    fetchComments();
  }, [fetchComments]);

  const handleAddComment = async (e) => {
    e.preventDefault();
    const trimmed = newComment.trim();
    if (!trimmed || isPosting) return;

    setIsPosting(true);
    setError(null);

    try {
      const data = await apiFetch(`shared-feed/${feedItemId}/comment`, {
        method: 'POST',
        body: { content: trimmed },
      });

      const created = data?.comment;
      if (!created || !created.id) throw new Error('Unexpected response format');

      // Add newest comment to top (feels instant). If you want bottom, use [...prev, created]
      setComments((prev) => [created, ...prev]);
      setNewComment('');
      setVisibleCommentsCount((prevCount) => Math.max(prevCount, 1) + 1);
    } catch (err) {
      console.error('Error posting comment:', err);
      setError(err?.message || 'Failed to post comment');
    } finally {
      setIsPosting(false);
    }
  };

  const handleLoadMoreComments = () => setVisibleCommentsCount((prev) => prev + 3);

  const renderComments = () =>
    comments.slice(0, visibleCommentsCount).map((comment) => (
      <motion.li
        key={comment.id}
        className="gc-comment"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22 }}
      >
        <div className="gc-commentHeader">
          <span className="gc-commentAuthor">{comment.displayName || 'Unknown'}</span>
        </div>

        <p className="gc-commentContent">{comment.content}</p>
      </motion.li>
    ));

  return (
    <section className="gc-commentSection" aria-label="Comments">
      <div className="gc-commentTitleRow">
        <h4 className="gc-commentTitle">Comments</h4>

        <button
          type="button"
          className="gc-commentRefresh"
          onClick={fetchComments}
          disabled={isLoading}
          title="Refresh comments"
        >
          {isLoading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      {safeErrorMessage && (
        <div className="gc-commentError" role="alert">
          <span>⚠ {safeErrorMessage}</span>
          <button type="button" className="gc-commentErrorBtn" onClick={() => setError(null)}>
            Dismiss
          </button>
        </div>
      )}

      <div className="gc-commentsContainer">
        <ul className="gc-commentsList">
          <AnimatePresence initial={false}>
            {isLoading ? (
              <motion.li
                key="loading"
                className="gc-commentEmpty"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              >
                Loading comments…
              </motion.li>
            ) : comments.length === 0 ? (
              <motion.li
                key="no-comments"
                className="gc-commentEmpty"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              >
                No comments yet.
              </motion.li>
            ) : (
              renderComments()
            )}
          </AnimatePresence>
        </ul>
      </div>

      {hasMoreComments && !isLoading && (
        <button
          type="button"
          className="gc-loadMore"
          onClick={handleLoadMoreComments}
          aria-label="Load more comments"
        >
          Load more
        </button>
      )}

      <form className="gc-addCommentForm" onSubmit={handleAddComment}>
        <input
          type="text"
          placeholder="Add a comment…"
          value={newComment}
          onChange={(e) => setNewComment(e.target.value)}
          aria-label="Add a comment"
          required
          disabled={isPosting}
          className="gc-commentInput"
        />
        <button
          type="submit"
          disabled={isPosting || !newComment.trim()}
          aria-label="Post comment"
          className="gc-commentPostBtn"
        >
          {isPosting ? 'Posting…' : 'Post'}
        </button>
      </form>
    </section>
  );
}

CommentSection.propTypes = {
  feedItemId: PropTypes.number.isRequired,
  visibleCommentsCount: PropTypes.number.isRequired,
  setVisibleCommentsCount: PropTypes.func.isRequired,
};

export default CommentSection;
