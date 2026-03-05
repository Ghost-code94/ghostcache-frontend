import { useState, useContext, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthContext } from '../../context/AuthContext';
import { apiFetch } from '../../utils/api';

// ✅ centralized notifier
import { notify } from '../../ui/toast';

const isUnauthorized = (err) =>
  err?.status === 401 || err?.errorCode === 'UNAUTHORIZED' || err?.message === 'Unauthorized';

export function useLogin() {
  const [loginData, setLoginData] = useState({ email: '', password: '' });
  const [responseMessage, setResponseMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [resetInFlight, setResetInFlight] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  const navigate = useNavigate();
  const { login: authLogin } = useContext(AuthContext);

  const handleChange = useCallback((e) => {
    const { name, value } = e.target;
    setLoginData((prev) => ({ ...prev, [name]: value }));
    setResponseMessage('');
  }, []);

  const handleSubmit = useCallback(
    async (e) => {
      e.preventDefault();
      setResponseMessage('');
      setIsSubmitting(true);

      try {
        const result = await authLogin(loginData);

        if (result?.success) {
          notify.success('login-success', 'Logged in successfully.');
          navigate('/dashboard');
        } else {
          const msg = result?.error || 'Failed to login.';
          setResponseMessage(msg);
          notify.error('login-failed', msg);
        }
      } catch (error) {
        if (isUnauthorized(error)) {
          notify.error('login-unauthorized', 'Invalid credentials.');
        } else {
          notify.error('login-error', error?.message || 'Login failed.');
        }

        setResponseMessage(error?.message || 'An error occurred. Please try again.');
      } finally {
        setIsSubmitting(false);
      }
    },
    [authLogin, loginData, navigate]
  );

  const handlePasswordReset = useCallback(async () => {
    if (!loginData.email) {
      notify.warn('reset-no-email', 'Enter your email first.');
      return;
    }

    setResponseMessage('');
    setIsSubmitting(true);
    setResetInFlight(true);

    try {
      const response = await apiFetch('password-reset', {
        method: 'POST',
        body: { email: loginData.email },
      });

      const msg =
        response?.message ||
        'If the email exists, a password reset link has been sent.';

      setResponseMessage(msg);
      notify.success('reset-sent', msg);
    } catch (error) {
      if (!isUnauthorized(error)) {
        notify.error('reset-error', error?.message || 'Password reset failed.');
      }

      setResponseMessage(error?.message || 'An error occurred. Please try again.');
    } finally {
      setResetInFlight(false);
      setIsSubmitting(false);
    }
  }, [loginData.email]);

  const handleGoogleLogin = useCallback(() => {
    if (googleBusy) return;
    setGoogleBusy(true);
    const apiBase = (import.meta.env.REACT_APP_API_URL || `${window.location.origin}/api`).replace(/\/+$/, '');
    const next = '/dashboard';
    window.location.href = `${apiBase}/auth/google?next=${encodeURIComponent(next)}`;
  }, [googleBusy]);

  return {
    loginData,
    responseMessage,
    isSubmitting,
    resetInFlight,
    googleBusy,
    handleChange,
    handleSubmit,
    handlePasswordReset,
    handleGoogleLogin,
  };
}
