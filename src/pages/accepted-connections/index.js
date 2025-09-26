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

  return (
    <div className={styles.acceptedConnectionsPage}>
      {/* unify toasts with Inbox */}
      <ToastContainer containerId="root-toaster" position="top-center" newestOnTop />

      <div className={styles.acceptedConnectionsContainer}>
        <div className={styles.headerRow}>
          <h2 className={styles.acceptedConnectionsHeader}>My Accepted Connections</h2>

          {/* E2EE status + generator */}
          <div style={{display:'flex', alignItems:'center', gap:10}}>
            <span
              title={state.selfE2EEReady ? 'E2EE key published' : 'E2EE not enabled'}
              style={{
                width:10, height:10, borderRadius:'50%',
                backgroundColor: state.selfE2EEReady ? '#22c55e' : '#f59e0b'
              }}
            />
            <button
              onClick={state.handleGenerateKey}
              disabled={state.isKeyBusy}
              className={styles.generateBtn}
              style={{
                padding:'8px 12px',
                borderRadius:10,
                border:'1px solid #e5e7eb',
                background: state.isKeyBusy ? '#f3f4f6' : '#111827',
                color: state.isKeyBusy ? '#6b7280' : '#ffffff',
                fontWeight:600,
                cursor: state.isKeyBusy ? 'not-allowed' : 'pointer'
              }}
            >
              {state.isKeyBusy ? 'Generating…' : 'Generate E2EE Key'}
            </button>
          </div>
        </div>

        {state.isLoading ? (
          <Loading />
        ) : state.error ? (
          <p className={styles.errorMessage}>{state.error}</p>
        ) : state.connections.length === 0 ? (
          <EmptyState />
        ) : (
          <ConnectionsList
            connections={state.connections}
            cacheBustValues={state.cacheBustValues}
            menuOpenFor={state.menuOpenFor}
            onViewProfile={state.handleViewProfile}
            onOpenSendMessage={state.handleOpenSendMessageModal}
            onToggleMenu={state.handleToggleMenu}
            onRemoveConnection={state.handleRemoveConnection}
          />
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
