import React from 'react';

export default function LoginForm({ loginData, isSubmitting, onChange }) {
  return (
    <>
      <label htmlFor="email">Email:</label>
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

      <label htmlFor="password">Password:</label>
      <input
        type="password"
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
    </>
  );
}
