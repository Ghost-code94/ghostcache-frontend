import React from 'react';

export default function PasswordResetButton({ onClick, disabled, busy }) {
  return (
    <div className="resetWrap">
      <button
        type="button"
        className="btn btn-secondary"
        disabled={disabled}
        onClick={onClick}
        aria-disabled={disabled}
      >
        {busy ? (
          <>
            <span className="btnSpinner" aria-hidden="true" />
            Sending reset…
          </>
        ) : (
          'Reset Password'
        )}
      </button>

      {!disabled && (
        <p className="resetHint">
          Enter your email above and we’ll send a reset link.
        </p>
      )}
    </div>
  );
}
