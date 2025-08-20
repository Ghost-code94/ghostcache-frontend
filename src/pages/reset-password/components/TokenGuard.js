import React from 'react';

export default function TokenGuard({ token, invalidMessage }) {
  if (!token) {
    return (
      <p role="alert" className="response error">
        {invalidMessage}
      </p>
    );
  }
  return null;
}
