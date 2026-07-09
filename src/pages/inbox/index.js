// Inbox.jsx (fully mod)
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
      <div className="inbox-topbar">
        <div className="inbox-status">
          <span
            className="inbox-e2ee-dot"
            style={{
              backgroundColor: state.selfE2EEReady ? '#22c55e' : '#f59e0b',
            }}
            title={state.selfE2EEReady ? 'E2EE key published' : 'E2EE not enabled'}
          />
          <span className="inbox-e2ee-text">
            {state.selfE2EEReady ? 'E2EE is enabled on this device' : 'E2EE is not enabled yet'}
          </span>
        </div>

        {/* ✅ GhostCache “metal” action buttons (responsive) */}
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

          {/* Generate key (shorter label avoids ugly mobile wraps) */}
          <button
            onClick={state.handleGenerateKey}
            disabled={state.isKeyBusy}
            aria-busy={state.isKeyBusy}
            className="gc-metal-btn gc-metal-generate"
            title="Generate and publish your E2EE key"
          >
            {state.isKeyBusy ? 'Generating…' : 'Generate Key'}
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
          canDeleteGroup={state.canDeleteGroup}
          onTouchStart={state.handleTouchStart}
          onTouchMove={state.handleTouchMove}
          onTouchEnd={state.handleTouchEnd}
        />
      )}

      {state.showModal && state.selectedUser && (
        <ConversationModal
          selectedUser={state.selectedUser}
          replyText={state.replyText}
          aiModel={state.aiModel}
          isSending={state.isSending}
          isDecrypting={state.isDecrypting}
          hasEncryptedInSelected={state.hasEncryptedInSelected}
          onChangeReply={state.setReplyText}
          onChangeAiModel={state.setAiModel}
          onDecrypt={state.handleDecryptSelected}
          onSend={state.handleReplySend}
          onClose={state.closeModal}
        />
      )}
    </div>
  );
}
