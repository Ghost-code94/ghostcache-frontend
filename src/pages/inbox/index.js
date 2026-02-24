import React from 'react';
import './Inbox.css';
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
      <div
        className="inbox-topbar"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          marginBottom: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: '50%',
              backgroundColor: state.selfE2EEReady ? '#22c55e' : '#f59e0b',
            }}
            title={state.selfE2EEReady ? 'E2EE key published' : 'E2EE not enabled'}
          />
          <span style={{ fontSize: 14, color: '#666' }}>
            {state.selfE2EEReady ? 'E2EE is enabled on this device' : 'E2EE is not enabled yet'}
          </span>
        </div>

        {/* ✅ GhostCache “metal” action buttons */}
        <div className="inbox-actions">
          {/* Import */}
          <button
            onClick={state.handleImportBackup}
            disabled={state.isImporting}
            aria-busy={state.isImporting}
            className="gc-metal-btn gc-metal-import"
            title="Fetch encrypted key backup from cloud"
          >
            {state.isImporting ? 'Importing…' : 'Import from Cloud'}
          </button>

          {/* Export */}
          <button
            onClick={state.handleExportBackup}
            disabled={state.isExporting}
            aria-busy={state.isExporting}
            className="gc-metal-btn gc-metal-export"
            title="Upload encrypted key backup to cloud"
          >
            {state.isExporting ? 'Exporting…' : 'Export to Cloud'}
          </button>

          {/* Generate key */}
          <button
            onClick={state.handleGenerateKey}
            disabled={state.isKeyBusy}
            aria-busy={state.isKeyBusy}
            className="gc-metal-btn"
            title="Generate and publish your E2EE key"
          >
            {state.isKeyBusy ? 'Generating…' : 'Generate E2EE Key'}
          </button>
        </div>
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
          isDecrypting={state.isDecrypting}
        />
      )}
    </div>
  );
}