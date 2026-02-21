import { useState, useContext, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthContext } from '../../context/AuthContext';
import { apiFetch } from '../../utils/api';

export function useLogin() {
  const [loginData, setLoginData] = useState({ email: '', password: '' });
  const [responseMessage, setResponseMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [resetInFlight, setResetInFlight] = useState(false);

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
          // Success: navigate. No toast here.
          navigate('/dashboard');
        } else {
          // Failure: show inline message; (if authLogin uses apiFetch internally, apiFetch may toast too)
          const msg = result?.error || 'Failed to login.';
          setResponseMessage(msg);
        }
      } catch (error) {
        // If authLogin throws from apiFetch, centralized toasts will likely handle common statuses.
        const msg = error?.message || 'An error occurred. Please try again.';
        setResponseMessage(msg);
      } finally {
        setIsSubmitting(false);
      }
    },
    [authLogin, loginData, navigate]
  );

  const handlePasswordReset = useCallback(async () => {
    setResponseMessage('');
    setIsSubmitting(true);
    setResetInFlight(true);

    try {
      const response = await apiFetch('password-reset', {
        method: 'POST',
        body: { email: loginData.email },
      });

      // Password reset is a "success message" case; apiFetch doesn't toast success.
      // Use inline response text instead.
      setResponseMessage(response?.message || 'If the email exists, a password reset link has been sent.');
    } catch (error) {
      // apiFetch will toast for many error classes; we also keep inline text for this page.
      const msg = error?.message || 'An error occurred. Please try again.';
      setResponseMessage(msg);
    } finally {
      setResetInFlight(false);
      setIsSubmitting(false);
    }
  }, [loginData.email]);

  return {
    // state
    loginData,
    responseMessage,
    isSubmitting,
    resetInFlight,

    // handlers
    handleChange,
    handleSubmit,
    handlePasswordReset,
  };
}