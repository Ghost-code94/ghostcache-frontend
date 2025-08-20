import React from 'react';

export default function Header({ query }) {
  return (
    <div className="header">
      <h1>Search Results for "{query}"</h1>
    </div>
  );
}
