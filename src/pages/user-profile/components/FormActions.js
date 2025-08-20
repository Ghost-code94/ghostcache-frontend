import React from 'react';

export default function FormActions({ isBusy, onDelete }) {
  return (
    <div>
      <button type="submit" className="btn btn-primary save-button" disabled={isBusy}>
        {isBusy ? 'Saving...' : 'Save Changes'}
      </button>

      <button
        type="button"
        className="btn btn-danger delete-button"
        onClick={onDelete}
        disabled={isBusy}
        style={{ marginLeft: '10px' }}
      >
        Delete Account
      </button>
    </div>
  );
}
