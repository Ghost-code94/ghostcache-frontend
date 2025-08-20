import React from 'react';
import './SearchResults.css';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

import { useSearchResults } from './useSearchResults';
import Header from './components/Header';
import Loading from './components/Loading';
import Empty from './components/Empty';
import ErrorState from './components/ErrorState';
import UserList from './components/UserList';
import MessageModal from './components/MessageModal';

export default function SearchResultsPage() {
  const s = useSearchResults();

  if (s.loading || s.authLoading) {
    return (
      <div className="search-results-page">
        <Loading />
      </div>
    );
  }

  if (s.error) {
    return (
      <div className="search-results-page">
        <ErrorState message={s.error} />
        <ToastContainer position="top-right" autoClose={5000} hideProgressBar />
      </div>
    );
  }

  if (s.users.length === 0) {
    return (
      <div className="search-results-page">
        <Header query={s.query} />
        <Empty />
        <ToastContainer position="top-right" autoClose={5000} hideProgressBar />
      </div>
    );
  }

  return (
    <div className="search-results-page">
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
          maxChars={100}
        />
      )}

      <ToastContainer position="top-right" autoClose={5000} hideProgressBar />
    </div>
  );
}
