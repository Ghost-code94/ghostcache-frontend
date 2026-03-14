import React, { useEffect } from 'react';
import './Login.css';

import { useLogin } from './useLogin';
import LoginForm from './components/LoginForm';
import PasswordResetButton from './components/PasswordResetButton';
import GoogleSignInButton from '../landing/components/GoogleSignInButton';

export default function LoginPage() {
  const state = useLogin();

  useEffect(() => {
    document.body.classList.add('login-body');
    return () => document.body.classList.remove('login-body');
  }, []);

  return (
    <div className="login-page">
      <form
        onSubmit={state.handleSubmit}
        className="login-form"
        aria-label="Login Form"
      >
        <h2>Login</h2>

        <LoginForm
          loginData={state.loginData}
          isSubmitting={state.isSubmitting}
          onChange={state.handleChange}
        />

        <button
          type="submit"
          className="btn btn-primary"
          disabled={state.isSubmitting}
          aria-disabled={state.isSubmitting}
        >
          {state.isSubmitting ? 'Logging in...' : 'Login'}
        </button>

        <div className="login-divider" aria-hidden="true">
          <span>or</span>
        </div>

        <GoogleSignInButton
          onClick={state.handleGoogleLogin}
          isLoading={state.googleBusy}
          disabled={state.isSubmitting || state.googleBusy}
          variant="full"
          className="login-google-btn"
        />

        <PasswordResetButton
          onClick={state.handlePasswordReset}
          disabled={state.isSubmitting || state.googleBusy || !state.loginData.email}
          busy={state.isSubmitting && state.resetInFlight}
        />

        {state.responseMessage && (
          <p
            className={`response ${
              state.responseMessage.toLowerCase().includes('error') ? 'error' : 'success'
            }`}
            role="alert"
          >
            {state.responseMessage}
          </p>
        )}
      </form>
    </div>
  );
}
