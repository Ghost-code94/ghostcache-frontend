import React from 'react';
import './Login.css';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

import { useLogin } from './useLogin';
import LoginForm from './components/LoginForm';
import PasswordResetButton from './components/PasswordResetButton';

import { Link } from 'react-router-dom';


export default function LoginPage() {
  const state = useLogin();

  return (
    <div className="login-page">
      <ToastContainer />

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

        <PasswordResetButton
          onClick={state.handlePasswordReset}
          disabled={state.isSubmitting || !state.loginData.email}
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

      <div
          className="legal-links"
          data-aos="fade-up"
          data-aos-delay="150"
        >
          <Link to="/privacy">Privacy</Link>
          <span className="legal-sep">•</span>
          <Link to="/terms">Terms</Link>
      </div>

    </div>
  );
}
