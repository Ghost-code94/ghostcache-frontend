import { useEffect, useState, useCallback } from 'react';
import { toast } from 'react-toastify';
import { apiFetch } from '../../utils/api';

export function useResetPassword() {
  const [newPassword, setNewPassword] = useState('');
  const [token, setToken] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [responseMessage, setResponseMessage] = useState('');

  // Derived helper to centralize “invalid token” text handling
  const invalidTokenMessage = 'Invalid or missing token. Please check your link.';

  // Parse token from query param once
  useEffect(() => {
    const queryParams = new URLSearchParams(window.location.search);
    const resetToken = queryParams.get('token');
    if (!resetToken) {
      setResponseMessage(invalidTokenMessage);
    } else {
      setToken(resetToken);
    }
  }, []);

  const handlePasswordChange = useCallback((e) => {
    setNewPassword(e.target.value);
  }, []);

  const handleSubmit = useCallback(async (e) => {
    e.preventDefault();

    if (!newPassword) {
      setResponseMessage('Please enter a new password.');
      return;
    }

    setIsSubmitting(true);
    setResponseMessage('');

    try {
      const result = await apiFetch('password-reset/confirm', {
        method: 'POST',
        body: { token, newPassword },
      });

      if (result.message) {
        toast.success(result.message);
        setResponseMessage(result.message);
        // Optionally navigate('/login') here if desired
      } else if (result.error) {
        setResponseMessage(result.error);
        toast.error(result.error);
      }
    } catch (error) {
      const errorMsg = error.message || 'An error occurred. Please try again.';
      setResponseMessage(errorMsg);
      toast.error(errorMsg);
    } finally {
      setIsSubmitting(false);
    }
  }, [newPassword, token]);

  return {
    // state
    newPassword,
    token,
    isSubmitting,
    responseMessage,
    invalidTokenMessage,

    // handlers
    handlePasswordChange,
    handleSubmit,
  };
}
