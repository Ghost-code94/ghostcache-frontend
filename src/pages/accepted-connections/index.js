import React from 'react';
import styles from './AcceptedConnections.module.css';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

import { useAcceptedConnections } from './useAcceptedConnections';
import Loading from './components/Loading';
import EmptyState from './components/EmptyState';
import ConnectionsList from './components/ConnectionsList';
import MessageModal from './components/MessageModal';

export default function AcceptedConnectionsPage() {
  const state = useAcceptedConnections();

  const showInitialLoader = state.isLoading && !state.initialLoaded; // if you expose it
  const showInlineLoader = state.isLoading && state.initialLoaded;   // if you expose it

  return (
    <div className={styles.acceptedConnectionsPage}>
      {/* unify toasts with Inbox */}
      <ToastContainer containerId="root-toaster" position="top-center" newestOnTop />

      <div className={styles.acceptedConnectionsContainer}>
        <div className={styles.headerRow}>
          <h2 className={styles.acceptedConnectionsHeader}>My Accepted Connections</h2>

          {/* E2EE status + generator + searchable username */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span
                title={state.selfE2EEReady ? 'E2EE key published' : 'E2EE not enabled'}
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: '50%',
                  backgroundColor: state.selfE2EEReady ? '#22c55e' : '#f59e0b'
                }}
              />
              <button
                onClick={state.handleGenerateKey}
                disabled={state.isKeyBusy}
                className={styles.generateBtn}
                style={{
                  padding: '8px 12px',
                  borderRadius: 10,
                  border: '1px solid #e5e7eb',
                  background: state.isKeyBusy ? '#f3f4f6' : '#111827',
                  color: state.isKeyBusy ? '#6b7280' : '#ffffff',
                  fontWeight: 600,
                  cursor: state.isKeyBusy ? 'not-allowed' : 'pointer'
                }}
              >
                {state.isKeyBusy ? 'Generating…' : 'Generate E2EE Key'}
              </button>
            </div>

            {/* ✅ searchable username */}
            <div style={{ fontSize: 12, color: '#6b7280', fontWeight: 600 }}>
              Searchable username:{' '}
              <span style={{ color: '#111827' }}>
                {state.selfUsername ? state.selfUsername : '…'}
              </span>
            </div>
          </div>
        </div>

        {/* INITIAL LOADER (only when first page is loading) */}
        {state.isLoading && state.connections.length === 0 ? (
          <Loading />
        ) : state.error ? (
          <p className={styles.errorMessage}>{state.error}</p>
        ) : state.connections.length === 0 ? (
          <EmptyState />
        ) : (
          <>
            <ConnectionsList
              connections={state.connections}
              cacheBustValues={state.cacheBustValues}
              menuOpenFor={state.menuOpenFor}
              onViewProfile={state.handleViewProfile}
              onOpenSendMessage={state.handleOpenSendMessageModal}
              onToggleMenu={state.handleToggleMenu}
              onRemoveConnection={state.handleRemoveConnection}
            />

            {/* Footer text (optional but nice) */}
            <div style={{ display: 'flex', justifyContent: 'center', marginTop: 16 }}>
              {state.hasMore ? (
                <span style={{ color: '#6b7280', fontWeight: 600 }}>
                  {state.isLoading ? 'Loading…' : 'Scroll for more'}
                </span>
              ) : (
                <span style={{ color: '#6b7280', fontWeight: 600 }}>
                  You’re all caught up.
                </span>
              )}
            </div>

            {/* Sentinel (THIS is what triggers pagination) */}
            <div
              ref={state.sentinelRef}
              aria-hidden="true"
              style={{ height: 1, width: '100%', marginTop: 1 }}
            />
          </>
        )}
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
