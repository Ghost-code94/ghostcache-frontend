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
      <div className={styles.acceptedConnectionsContainer}>
        <h2 className={styles.acceptedConnectionsHeader}>My Accepted Connections</h2>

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

      <ToastContainer position="top-right" autoClose={5000} hideProgressBar />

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
