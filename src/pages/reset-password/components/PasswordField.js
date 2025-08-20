import React from 'react';

export default function PasswordField({ value, onChange }) {
  return (
    <>
      <label htmlFor="newPassword">New Password:</label>
      <input
        type="password"
        id="newPassword"
        name="newPassword"
        value={value}
        onChange={onChange}
        required
        placeholder="Enter your new password"
        aria-required="true"
        autoComplete="new-password"
      />
    </>
  );
}
