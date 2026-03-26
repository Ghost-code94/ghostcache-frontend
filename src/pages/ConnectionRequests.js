import React, { useEffect, useState, useCallback, useContext } from 'react';
import { useNavigate } from 'react-router-dom';
import styles from './ConnectionRequests.module.css';
import { AuthContext } from '../context/AuthContext';
import { WebSocketContext } from '../context/WebSocketContext';
import { apiFetch } from '../utils/api';
import { refreshAcceptedConnectionsCached } from '../utils/acceptedConnectionsCache';
import ImageWithFallback from '../utils/ImageWithFallback';

// ✅ centralized notifier (swap path if yours is ../ui/toast)
import { notify } from '../ui/toast';

const isUnauthorized = (err) =>
  err?.status === 401 || err?.errorCode === 'UNAUTHORIZED' || err?.message === 'Unauthorized';

function ConnectionRequests() {
  const [pendingRequests, setPendingRequests] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  const navigate = useNavigate();
  const { user, loading: authLoading } = useContext(AuthContext);
  const { cacheBustValues } = useContext(WebSocketContext);

  const pendingCount = pendingRequests.length;

  const fetchPendingRequests = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await apiFetch('connections/pending', { method: 'GET' });
      setPendingRequests(data?.pendingRequests || []);
    } catch (error) {
      // apiFetch will toast for 401/402/429/5xx; we still want a user-facing failure here
      notify.error('pending-requests-fetch', 'Error fetching pending connection requests.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;

    if (!user) {
      notify.error('conn-req-login', 'You must be logged in to view connection requests.');
      navigate('/login');
      return;
    }

    fetchPendingRequests();
  }, [fetchPendingRequests, authLoading, user, navigate]);

  const removeRequestById = useCallback((id) => {
    setPendingRequests((prev) => prev.filter((request) => request.requesterId !== id));
  }, []);

  const handleApproveRequest = useCallback(
    async (id) => {
      try {
        await apiFetch('connections/approve', {
          method: 'POST',
          body: { requesterId: Number(id) },
        });
        await refreshAcceptedConnectionsCached();
        removeRequestById(id);
        notify.success('conn-req-approved', 'Connection request approved!');
      } catch (error) {
        if (isUnauthorized(error)) {
          navigate('/login');
          return;
        }
        notify.error(
          'conn-req-approve-failed',
          error?.message ? `Error approving request: ${error.message}` : 'Error approving request.'
        );
      }
    },
    [navigate, removeRequestById]
  );

  const handleDeclineRequest = useCallback(
    async (id) => {
      try {
        await apiFetch('connections/decline', {
          method: 'POST',
          body: { requesterId: Number(id) },
        });
        removeRequestById(id);
        notify.success('conn-req-declined', 'Connection request declined.');
      } catch (error) {
        if (isUnauthorized(error)) {
          navigate('/login');
          return;
        }
        notify.error(
          'conn-req-decline-failed',
          error?.message ? `Error declining request: ${error.message}` : 'Error declining request.'
        );
      }
    },
    [navigate, removeRequestById]
  );

  // Loading state
  if (isLoading || authLoading) {
    return (
      <div className={styles.connectionRequestsPage}>
        <div className={styles.shell}>
          <header className={styles.hero}>
            <div className={styles.heroTopRow}>
              <div className={styles.kicker}>SOCIAL</div>
              <span className={`${styles.pill} ${styles.pillMuted}`}>Loading</span>
            </div>
            <h1 className={styles.title}>Connection Requests</h1>
            <p className={styles.subtitle}>Checking who wants to connect…</p>
          </header>

          <div className={styles.loadingCard}>
            <div className={styles.spinner} aria-hidden="true" />
            <p>Loading pending connection requests…</p>
          </div>
        </div>
      </div>
    );
  }

  // Empty state
  if (pendingCount === 0) {
    return (
      <div className={styles.connectionRequestsPage}>
        <div className={styles.shell}>
          <header className={styles.hero}>
            <div className={styles.heroTopRow}>
              <div className={styles.kicker}>SOCIAL</div>
              <span className={`${styles.pill} ${styles.pillOn}`}>0 pending</span>
            </div>
            <h1 className={styles.title}>Connection Requests</h1>
            <p className={styles.subtitle}>You’re all caught up.</p>
          </header>

          <div className={styles.emptyCard}>
            <h2 className={styles.emptyTitle}>All clear ✨</h2>
            <p className={styles.emptyText}>No pending connection requests right now.</p>

            <div className={styles.emptyActions}>
              <button
                className={`${styles.btn} ${styles.btnSecondary}`}
                onClick={() => navigate('/dashboard')}
                type="button"
              >
                Back to Feed
              </button>
              <button
                className={`${styles.btn} ${styles.btnPrimary}`}
                onClick={fetchPendingRequests}
                type="button"
              >
                Refresh
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Normal state
  return (
    <div className={styles.connectionRequestsPage}>
      <div className={styles.shell}>
        <header className={styles.hero}>
          <div className={styles.heroTopRow}>
            <div className={styles.kicker}>SOCIAL</div>
            <span className={`${styles.pill} ${styles.pillOn}`}>{pendingCount} pending</span>
          </div>
          <h1 className={styles.title}>Connection Requests</h1>
          <p className={styles.subtitle}>Review and respond to people who want to connect with you.</p>
        </header>

        <ul className={styles.pendingRequestsList}>
          {pendingRequests.map((request) => {
            const id = request.requesterId;

            const cacheBustValue = cacheBustValues?.[String(id)] || '';
            const baseUrl = request.avatarUrl || '/default-avatar.jpg';
            const separator = baseUrl.includes('?') ? '&' : '?';
            const imageUrl = cacheBustValue ? `${baseUrl}${separator}cacheBust=${cacheBustValue}` : baseUrl;

            return (
              <li key={id} className={styles.pendingRequestItem}>
                <div className={styles.requesterInfo}>
                  <ImageWithFallback
                    src={imageUrl}
                    fallbackSrc="/default-avatar.jpg"
                    alt={`${request.requesterName}'s avatar`}
                    className={styles.requesterAvatar}
                  />

                  <div className={styles.requesterDetails}>
                    <h3 title={request.requesterName}>{request.requesterName}</h3>
                    <p title={request.requesterEmail || ''}>
                      {request.requesterEmail || 'Email not available'}
                    </p>
                    <p className={styles.requestTimestamp}>
                      Requested on: {new Date(request.timestamp).toLocaleString()}
                    </p>
                  </div>
                </div>

                <div className={styles.requestActions}>
                  <button
                    className={`${styles.btn} ${styles.btnPrimary}`}
                    onClick={() => handleApproveRequest(id)}
                    aria-label={`Approve request from ${request.requesterName}`}
                    type="button"
                  >
                    ✅ Approve
                  </button>

                  <button
                    className={`${styles.btn} ${styles.btnSecondary} ${styles.btnDangerHint}`}
                    onClick={() => handleDeclineRequest(id)}
                    aria-label={`Decline request from ${request.requesterName}`}
                    type="button"
                  >
                    ❌ Decline
                  </button>
                </div>
              </li>
            );
          })}
        </ul>

        <div className={styles.footerRow}>
          <button
            className={`${styles.btn} ${styles.btnSecondary}`}
            onClick={() => navigate('/feed')}
            type="button"
          >
            Back
          </button>

          <button
            className={`${styles.btn} ${styles.btnPrimary}`}
            onClick={fetchPendingRequests}
            type="button"
          >
            Refresh
          </button>
        </div>
      </div>
    </div>
  );
}

export default ConnectionRequests;
