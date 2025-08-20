import React from 'react';
export default function ErrorState({ message }) {
  return <p style={{ color: 'red' }}>Error: {message}</p>;
}
