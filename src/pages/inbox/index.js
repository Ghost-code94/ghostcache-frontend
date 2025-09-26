import React from 'react';
import './Inbox.css';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import 'animate.css/animate.min.css';

import { useInbox } from './useInbox';
import Loading from './components/Loading';
import EmptyState from './components/EmptyState';
import ConversationList from './components/ConversationList';
import ConversationModal from './components/ConversationModal';

export default function Inbox() {
  const state = useInbox();

  return (
    <div className="inbox-page">
      <ToastContainer containerId="root-toaster" />

      {/* Top bar with manual E2EE control */}
      <div className="inbox-topbar" style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 12 }}>
        <button
          onClick={state.generateE2EEKey}
          disabled={state.isGeneratingKey}
          className="btn btn-primary"
          aria-label="Generate end-to-end encryption key"
        >
          {state.isGeneratingKey ? 'Generating…' : 'Generate E2EE key'}
        </button>

        <span
          role="status"
          title={
            state.selfE2EEReady
              ? 'Your public key is published; others can encrypt to you.'
              : 'No E2EE key yet; generate one to receive encrypted messages.'
          }
          style={{
            padding: '4px 8px',
            borderRadius: 12,
            fontSize: 12,
            background: state.selfE2EEReady ? '#e6ffed' : '#fff3cd',
            border: '1px solid',
            borderColor: state.selfE2EEReady ? '#34c759' : '#ffcc00',
            color: state.selfE2EEReady ? '#0a662a' : '#7a5d00'
          }}
        >
          {state.selfE2EEReady ? 'E2EE ready' : 'E2EE not set up'}
        </span>
      </div>

      {state.isLoading ? (
        <Loading />
      ) : state.groupedMessages.length === 0 ? (
        <EmptyState />
      ) : (
        <ConversationList
          groups={state.groupedMessages}
          swipeOffsets={state.swipeOffsets}
          onSelect={state.handleSelectUser}
          onDeleteClick={state.handleDeleteClick}
          onTouchStart={state.handleTouchStart}
          onTouchMove={state.handleTouchMove}
          onTouchEnd={state.handleTouchEnd}
        />
      )}

      {state.showModal && state.selectedUser && (
        <ConversationModal
          selectedUser={state.selectedUser}
          replyText={state.replyText}
          isSending={state.isSending}
          onChangeReply={state.setReplyText}
          onSend={state.handleReplySend}
          onClose={state.closeModal}
        />
      )}
    </div>
  );
}
