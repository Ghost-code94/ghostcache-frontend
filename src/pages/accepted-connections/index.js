import React, { useMemo } from 'react';
import styles from './AcceptedConnections.module.css';

import { useAcceptedConnections } from './useAcceptedConnections';
import EmptyState from './components/EmptyState';
import ConnectionsList from './components/ConnectionsList';
import MessageModal from './components/MessageModal';

export default function AcceptedConnectionsPage() {
  const state = useAcceptedConnections();

  const showInitialLoader = state.isLoading && !state.initialLoaded;
  const showInlineLoader = state.isLoading && state.initialLoaded;

  const banner = useMemo(() => {
    const text = state.uiError || state.uiMessage;
    if (!text) return null;
    const isError = Boolean(state.uiError);
    return (
      <div
        className={isError ? styles.bannerError : styles.bannerInfo}
        role={isError ? 'alert' : 'status'}
        style={{ marginBottom: 12 }}
      >
        {text}
      </div>
    );
  }, [state.uiError, state.uiMessage, styles.bannerError, styles.bannerInfo]);

  return (
    <div className={styles.acceptedConnectionsPage}>
      <div className={styles.shell}>
        {/* HERO */}
        <header className={styles.hero}>
          <div className={styles.heroTopRow}>
            <div className={styles.kicker}>SOCIAL</div>

            <div className={styles.heroRight}>
              <span
                className={`${styles.statusDot} ${
                  state.selfE2EEReady ? styles.statusDotOn : styles.statusDotWarn
                }`}
                title={state.selfE2EEReady ? 'E2EE key published' : 'E2EE not enabled'}
                aria-label={state.selfE2EEReady ? 'E2EE enabled' : 'E2EE not enabled'}
              />

              <button
                onClick={state.handleGenerateKey}
                disabled={state.isKeyBusy}
                className={`${styles.btn} ${styles.btnSecondary}`}
                type="button"
              >
                {state.isKeyBusy ? (
                  <>
                    <span className={styles.btnSpinner} aria-hidden="true" />
                    Generating…
                  </>
                ) : (
                  state.hasE2EEKeyMismatch ? 'Start Fresh E2EE' : 'Generate E2EE Key'
                )}
              </button>
            </div>
          </div>

          <h1 className={styles.title}>My Accepted Connections</h1>

          <div className={styles.heroMetaRow}>
            <p className={styles.subtitle}>
              Your network, ready to chat. Messages can be end-to-end encrypted.
            </p>

            <div className={styles.usernameMeta}>
              <span className={styles.usernameLabel}>Searchable username:</span>
              <span className={styles.usernameValue}>{state.selfUsername ? state.selfUsername : '…'}</span>
            </div>
          </div>
        </header>

        {/* CONTENT */}
        <div className={styles.contentCard}>
          {banner}

          {showInitialLoader && state.connections.length === 0 ? (
            <div className={styles.loadingCard}>
              <div className={styles.spinner} aria-hidden="true" />
              <p>Loading your accepted connections…</p>
            </div>
          ) : state.error ? (
            <div className={styles.errorCard} role="alert">
              <h2 className={styles.errorTitle}>Something went sideways</h2>
              <p className={styles.errorText}>{state.error}</p>
              <div className={styles.footerRow}>
                <button
                  className={`${styles.btn} ${styles.btnSecondary}`}
                  type="button"
                  onClick={() => window.location.reload()}
                >
                  Refresh page
                </button>
              </div>
            </div>
          ) : state.connections.length === 0 ? (
            <div className={styles.emptyWrap}>
              <EmptyState />
              <div className={styles.footerRow}>
                <button
                  className={`${styles.btn} ${styles.btnPrimary}`}
                  type="button"
                  onClick={state.handleGenerateKey}
                  disabled={state.isKeyBusy}
                >
                  Enable E2EE
                </button>
              </div>
            </div>
          ) : (
            <>
              <ConnectionsList
                connections={state.connections}
                cacheBustValues={state.cacheBustValues}
                onViewProfile={state.handleViewProfile}
                onOpenSendMessage={state.handleOpenSendMessageModal}
                onRemoveConnection={state.handleRemoveConnection}
              />

              {showInlineLoader && (
                <div className={styles.inlineLoader}>
                  <div className={styles.spinnerSm} aria-hidden="true" />
                  <span>Loading more…</span>
                </div>
              )}

              <div className={styles.hintRow}>
                {state.hasMore ? (
                  <span className={styles.hintText}>
                    {state.isLoading ? 'Loading…' : 'Scroll for more'}
                  </span>
                ) : (
                  <span className={styles.hintText}>You’re all caught up.</span>
                )}
              </div>

              <div ref={state.sentinelRef} aria-hidden="true" className={styles.sentinel} />
            </>
          )}
        </div>
      </div>

      {state.showModal && state.selectedUser && (
        <MessageModal
          styles={styles}
          selectedUser={state.selectedUser}
          message={state.message}
          textareaRef={state.messageTextareaRef}
          onChangeMessage={state.setMessage}
          onSend={state.handleSendMessage}
          onClose={state.handleCloseModal}
        />
      )}
    </div>
  );
}
