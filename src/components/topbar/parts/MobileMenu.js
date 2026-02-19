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
      className={`gc-topbar__mobileMenu ${active ? 'is-open' : ''}`}
      aria-label="Primary Navigation"
    >
      <form className="gc-topbar__search is-mobile" onSubmit={onSearchSubmit} role="search">
        <input
          type="text"
          className="gc-topbar__searchInput"
          placeholder="Search users..."
          value={searchValue}
          onChange={onSearchChange}
          aria-label="Search users"
        />
        <button type="submit" className="gc-topbar__searchBtn" aria-label="Search">
          🔍
        </button>
      </form>

      <button className="gc-topbar__menuBtn" onClick={onInbox} type="button">
        Inbox
      </button>
      <button className="gc-topbar__menuBtn" onClick={onConnections} type="button">
        Connections
      </button>
      <button className="gc-topbar__menuBtn" onClick={onRequests} type="button">
        Connection Requests
      </button>

      <button className="gc-topbar__menuBtn" onClick={onPayments} type="button">
        Subscriptions
      </button>

      <button className="gc-topbar__menuBtn gc-topbar__menuBtn--danger" onClick={onLogout} type="button">
        Logout
      </button>
    </nav>
  );
}
