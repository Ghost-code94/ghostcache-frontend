import React from 'react';

export default function SubmitButton({ disabled, isSubmitting }) {
  return (
    <button
      type="submit"
      className="btn btn-primary"
      disabled={disabled}
      aria-disabled={disabled}
    >
      {isSubmitting ? (
        <>
          <span className="btnSpinner" aria-hidden="true" />
          Resetting…
        </>
      ) : (
        'Reset Password'
      )}
    </button>
  );
}
