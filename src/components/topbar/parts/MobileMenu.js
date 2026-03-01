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
  onAiResponses,
  onPayments,
  onLogout,
  showSearch = true, // ✅ NEW/
}) {
  return (
    <nav
      ref={innerRef}
      className={`gc-topbar__mobileMenu ${active ? 'is-open' : ''}`}
      aria-label="Primary Navigation"
    >
      {showSearch && (
        <div className="gc-topbar__mobileSearch">
          <form className="gc-topbar__searchForm is-mobile" onSubmit={onSearchSubmit}>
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
        </div>
      )}

      <button className="gc-topbar__menuBtn" onClick={onInbox} type="button">Inbox</button>
      <button className="gc-topbar__menuBtn" onClick={onConnections} type="button">Connections</button>
      <button className="gc-topbar__menuBtn" onClick={onRequests} type="button">Connection Requests</button>
      <button className="gc-topbar__menuBtn" onClick={onAiResponses} type="button">AI Responses</button>
      <button className="gc-topbar__menuBtn" onClick={onPayments} type="button">Subscriptions</button>
      <button className="gc-topbar__menuBtn is-danger" onClick={onLogout} type="button">Logout</button>
    </nav>
  );
}
