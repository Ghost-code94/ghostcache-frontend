import React from 'react';
import './SearchResults.css';

import { useSearchResults } from './useSearchResults';
import Header from './components/Header';
import Loading from './components/Loading';
import Empty from './components/Empty';
import ErrorState from './components/ErrorState';
import UserList from './components/UserList';
import MessageModal from './components/MessageModal';

import { UI } from '../../ui/constants';

export default function SearchResultsPage() {
  const s = useSearchResults();

  if (s.loading || s.authLoading) {
    return (
      <div className="gc-searchResults">
        <Loading />
      </div>
    );
  }

  if (s.error) {
    return (
      <div className="gc-searchResults">
        <ErrorState message={s.error} />
      </div>
    );
  }

  if (s.users.length === 0) {
    return (
      <div className="gc-searchResults">
        <Header query={s.query} />
        <Empty />
      </div>
    );
  }

  return (
    <div className="gc-searchResults">
      <Header query={s.query} />

      <UserList
        users={s.users}
        connections={s.connections}
        onUserClick={s.handleUserClick}
        onViewClick={s.handleViewClick}
        onConnectClick={s.handleConnectClick}
        onMessageClick={s.handleMessageClick}
      />

      {s.showModal && s.selectedUser && (
        <MessageModal
          selectedUser={s.selectedUser}
          message={s.message}
          onChangeMessage={s.setMessage}
          onSend={s.handleSendMessage}
          onClose={() => s.setShowModal(false)}
          textareaRef={s.messageTextareaRef}
          maxChars={UI.searchResults.messageMaxChars}
        />
      )}
    </div>
  );
}
