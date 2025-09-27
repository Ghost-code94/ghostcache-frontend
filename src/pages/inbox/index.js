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
      {/* IMPORTANT: match containerId used in toasts */}
      <ToastContainer containerId="root-toaster" position="top-center" newestOnTop />

      {/* Top bar with Generate / Import / Export */}
      <div
        className="inbox-topbar"
        style={{display:'flex', alignItems:'center', justifyContent:'space-between', gap:12, marginBottom:12}}
      >
        <div style={{display:'flex', alignItems:'center', gap:8}}>
          <span
            style={{
              width:10, height:10, borderRadius:'50%',
              backgroundColor: state.selfE2EEReady ? '#22c55e' : '#f59e0b'
            }}
            title={state.selfE2EEReady ? 'E2EE key published' : 'E2EE not enabled'}
          />
          <span style={{fontSize:14, color:'#666'}}>
            {state.selfE2EEReady ? 'E2EE is enabled on this device' : 'E2EE is not enabled yet'}
          </span>
        </div>

        <div style={{display:'flex', gap:8}}>
          <button
            onClick={state.handleImportKey}
            style={{
              padding:'8px 12px',
              borderRadius:10,
              border:'1px solid #e5e7eb',
              background:'#ffffff',
              color:'#111827',
              fontWeight:600,
              cursor:'pointer'
            }}
            title="Restore your wrapped key from a backup JSON"
          >
            Import Key
          </button>

          <button
            onClick={state.handleExportKey}
            disabled={!state.hasWrappedKey}
            style={{
              padding:'8px 12px',
              borderRadius:10,
              border:'1px solid #e5e7eb',
              background: state.hasWrappedKey ? '#ffffff' : '#f3f4f6',
              color: state.hasWrappedKey ? '#111827' : '#6b7280',
              fontWeight:600,
              cursor: state.hasWrappedKey ? 'pointer' : 'not-allowed'
            }}
            title="Copy a backup JSON of your wrapped key"
          >
            Export Key
          </button>

          <button
            onClick={state.handleGenerateKey}
            disabled={state.isKeyBusy}
            style={{
              padding:'8px 12px',
              borderRadius:10,
              border:'1px solid #e5e7eb',
              background: state.isKeyBusy ? '#f3f4f6' : '#111827',
              color: state.isKeyBusy ? '#6b7280' : '#ffffff',
              fontWeight:600,
              cursor: state.isKeyBusy ? 'not-allowed' : 'pointer'
            }}
            title="Generate a new device keypair and publish your public key"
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
          // Decrypt button wiring
          onDecrypt={state.handleManualDecrypt}
          isDecrypting={state.isDecrypting}
        />
      )}
    </div>
  );
}
