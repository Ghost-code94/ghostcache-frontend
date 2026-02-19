// src/components/topbar/parts/SearchForm.jsx
import React from 'react';

export default function SearchForm({
  value,
  onChange,
  onSubmit,
  className = '',
  placeholder = 'Search users...',
  isMobile = false,
}) {
  return (
    <form
      className={`gc-topbar__search ${isMobile ? 'is-mobile' : ''} ${className}`}
      onSubmit={onSubmit}
      role="search"
    >
      <input
        type="text"
        className="gc-topbar__searchInput"
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        aria-label="Search users"
      />
      <button type="submit" className="gc-topbar__searchBtn" aria-label="Search">
        🔍
      </button>
    </form>
  );
}
