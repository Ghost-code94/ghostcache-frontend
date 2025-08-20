import React from 'react';

export default function Loading() {
  return (
    <div className="loading-container animate__animated animate__fadeIn">
      <div className="spinner"></div>
      <p>Loading messages...</p>
    </div>
  );
}
