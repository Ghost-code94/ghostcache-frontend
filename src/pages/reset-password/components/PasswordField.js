import React, { useState } from 'react';

export default function PasswordField({ value, onChange, strength }) {
  const [show, setShow] = useState(false);

  const percent = ((strength?.score || 0) / 5) * 100;

  return (
    <div className="form-group">
      <label htmlFor="newPassword" className="field-label">
        New Password
      </label>

      <div className="passwordFieldRow">
        <input
          type={show ? 'text' : 'password'}
          id="newPassword"
          name="newPassword"
          value={value}
          onChange={onChange}
          required
          placeholder="Enter your new password"
          aria-required="true"
          autoComplete="new-password"
        />

        <button
          type="button"
          className="passwordToggle"
          onClick={() => setShow((v) => !v)}
          aria-label={show ? 'Hide password' : 'Show password'}
          title={show ? 'Hide password' : 'Show password'}
        >
          {show ? 'Hide' : 'Show'}
        </button>
      </div>

      <div className="strengthWrap" aria-live="polite">
        <div className="strengthTopRow">
          <span className="strengthLabel">Strength</span>
          <span className="strengthValue">{strength?.label || 'Too weak'}</span>
        </div>

        <div
          className="strengthBar"
          role="progressbar"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className="strengthFill" style={{ width: `${percent}%` }} />
        </div>

        <ul className="strengthHints">
          <li className={strength?.hints?.length ? 'ok' : ''}>12+ characters</li>
          <li className={strength?.hints?.upper ? 'ok' : ''}>Uppercase letter</li>
          <li className={strength?.hints?.number ? 'ok' : ''}>Number</li>
          <li className={strength?.hints?.symbol ? 'ok' : ''}>Symbol</li>
        </ul>
      </div>
    </div>
  );
}
