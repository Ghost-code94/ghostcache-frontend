import React from 'react';

export default function PasswordResetButton({ onClick, disabled, busy }) {
  return (
    <button
      type="button"
      className="btn btn-secondary"
      disabled={disabled}
      onClick={onClick}
      aria-disabled={disabled}
    >
      {busy ? 'Processing...' : 'Reset Password'}
    </button>
  );
}
