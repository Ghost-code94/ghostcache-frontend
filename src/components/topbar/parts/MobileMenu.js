// src/components/topbar/parts/MobileMenu.jsx
import React from 'react';

export default function MobileMenu({
  innerRef,
  active,
  onSearchSubmit,
  searchValue,
  onSearchChange,
  onInbox,
  onConnections,
  onRequests,
  // onAi,
  onPayments,
  onLogout,
}) {
  return (
    <nav
      ref={innerRef}
      className={`top-buttons ${active ? 'active' : ''}`}
      aria-label="Primary Navigation"
    >
      <form className="search-form mobile-search" onSubmit={onSearchSubmit}>
        <input
          type="text"
          className="search-input"
          placeholder="Search users..."
          value={searchValue}
          onChange={onSearchChange}
          aria-label="Search users"
        />
        <button type="submit" className="search-button" aria-label="Search">
          🔍
        </button>
      </form>

      <button className="button gray-button inbox-button" onClick={onInbox} aria-label="Inbox">
        Inbox
      </button>
      <button className="button gray-button connections-button" onClick={onConnections} aria-label="Connections">
        Connections
      </button>
      <button className="button gray-button connection-request-button" onClick={onRequests} aria-label="Connection Requests">
        Connection Requests
      </button>
      {/* <button className="button gray-button ai-center-button" onClick={onAi} aria-label="Ai Center">
        Ai Center
      </button> */}
      <button className="button gray-button payments-button" onClick={onPayments} aria-label="Payments">
        Subscriptions
      </button>
      <button className="button logout-button" onClick={onLogout} aria-label="Logout">
        Logout
      </button>
    </nav>
  );
}
