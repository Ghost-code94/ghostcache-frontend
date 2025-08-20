import React from 'react';

export default function ResponseMessage({ message }) {
  if (!message) return null;

  const isError = message.toLowerCase().includes('error') || message.toLowerCase().includes('invalid');

  return (
    <p className={`response ${isError ? 'error' : 'success'}`} role="alert">
      {message}
    </p>
  );
}
