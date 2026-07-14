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

      <nav className="search-pagination" aria-label="Search result pages">
        <button type="button" onClick={() => s.handlePageChange(s.page - 1)} disabled={s.page === 1}>Previous</button>
        <span>Page {s.page} of {Math.max(1, Math.ceil(s.total / 10))}</span>
        <button type="button" onClick={() => s.handlePageChange(s.page + 1)} disabled={!s.hasNext}>Next</button>
      </nav>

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
