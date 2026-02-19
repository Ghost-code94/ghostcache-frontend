import React, { useState } from 'react';

export default function LoginForm({ loginData, isSubmitting, onChange }) {
  const [showPassword, setShowPassword] = useState(false);

  return (
    <>
      <div className="form-group">
        <label htmlFor="email">Email</label>

        <input
          type="email"
          id="email"
          name="email"
          value={loginData.email}
          onChange={onChange}
          required
          placeholder="Enter your email"
          aria-required="true"
          autoComplete="email"
          disabled={isSubmitting}
        />
      </div>

      <div className="form-group">
        <label htmlFor="password">Password</label>

        <div className="passwordFieldRow">
          <input
            type={showPassword ? 'text' : 'password'}
            id="password"
            name="password"
            value={loginData.password}
            onChange={onChange}
            required
            placeholder="Enter your password"
            aria-required="true"
            autoComplete="current-password"
            disabled={isSubmitting}
          />

          <button
            type="button"
            className="passwordToggle"
            onClick={() => setShowPassword(v => !v)}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
          >
            {showPassword ? 'Hide' : 'Show'}
          </button>
        </div>
      </div>
    </>
  );
}
