import React, { useState } from "react";

export default function FormActions({ isBusy, onDelete }) {
  const [confirmText, setConfirmText] = useState("");
  const canDelete = confirmText === "DELETE";

  return (
    <div className="form-actions">
      <button
        type="submit"
        className="btn btn-primary save-button"
        disabled={isBusy}
      >
        {isBusy ? "Saving..." : "Save Changes"}
      </button>

      {/* Danger zone */}
      <details className="danger-zone">
        <summary className="danger-toggle">
          Danger zone
        </summary>

        <div className="danger-panel">
          <p className="danger-text">
            Deleting your account is permanent and cannot be undone.
          </p>

          <p className="danger-instruction">
            Type <strong>DELETE</strong> to unlock account deletion.
          </p>

          <input
            className="danger-input"
            placeholder="Type DELETE to confirm"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
          />

          <button
            type="button"
            className="btn btn-secondary danger-delete"
            disabled={!canDelete || isBusy}
            onClick={onDelete}
          >
            Delete Account
          </button>
        </div>
      </details>
    </div>
  );
}
