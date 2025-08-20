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
      <ToastContainer />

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
