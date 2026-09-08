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
import E2eePasskeyPanel from './components/E2eePasskeyPanel';

const E2EE_STATUS = {
  ready: {
    color: '#22c55e',
    text: 'E2EE receive key is verified on this device',
  },
  mismatch: {
    color: '#ef4444',
    text: 'Local and server E2EE keys do not match — restore or activate the correct key',
  },
  'local-only': {
    color: '#f59e0b',
    text: 'Local E2EE key is not active on the server',
  },
  'server-only': {
    color: '#f59e0b',
    text: 'Unlock with a messaging passkey or import the matching E2EE key',
  },
  missing: {
    color: '#f59e0b',
    text: 'E2EE receive key is not configured on this device',
  },
  checking: {
    color: '#94a3b8',
    text: 'Checking E2EE key status…',
  },
};

export default function Inbox() {
  const state = useInbox();
  const keyStatus = E2EE_STATUS[state.e2eeState] || E2EE_STATUS.missing;

  return (
    <div className="inbox-page">
      <div className="inbox-topbar">
        <div className="inbox-status">
          <span
            className="inbox-e2ee-dot"
            style={{
              backgroundColor: keyStatus.color,
            }}
            title={keyStatus.text}
          />
          <span className="inbox-e2ee-text">
            {keyStatus.text}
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
            {state.isKeyBusy
              ? 'Generating…'
              : state.e2eeState === 'mismatch'
                ? 'Start Fresh'
                : 'Generate Key'}
          </button>
        </div>
      </div>

      <E2eePasskeyPanel onKeyChanged={state.probeSelfKey} onLock={state.handleLockMessages} keyId={state.myLocalKeyId} />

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
          isSending={state.isSending}
          isDecrypting={state.isDecrypting}
          hasEncryptedInSelected={state.hasEncryptedInSelected}
          onChangeReply={state.setReplyText}
          onDecrypt={state.handleDecryptSelected}
          onDecryptWithPassphrase={() => state.handleDecryptSelected({ method: 'passphrase' })}
          onSend={state.handleReplySend}
          onClose={state.closeModal}
        />
      )}
    </div>
  );
}
