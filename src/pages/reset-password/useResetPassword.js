import { useEffect, useState, useCallback, useMemo } from 'react';
import { toast } from 'react-toastify';
import { apiFetch } from '../../utils/api';

function scorePassword(pw) {
  const base = {
    score: 0,
    label: 'Too weak',
    hints: {
      length: (pw || '').length >= 12,
      upper: /[A-Z]/.test(pw || ''),
      lower: /[a-z]/.test(pw || ''),
      number: /\d/.test(pw || ''),
      symbol: /[^A-Za-z0-9]/.test(pw || ''),
    },
  };

  if (!pw) return base;

  let score = 0;
  if (pw.length >= 12) score++;
  if (/[A-Z]/.test(pw)) score++;
  if (/[a-z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;

  if (pw.length >= 16) score = Math.min(5, score + 1);

  score = Math.max(0, Math.min(5, score));

  const label =
    score <= 1 ? 'Too weak' :
    score === 2 ? 'Weak' :
    score === 3 ? 'Okay' :
    score === 4 ? 'Strong' : 'Very strong';

  return { score, label, hints: base.hints };
}

export function useResetPassword() {
  const [newPassword, setNewPassword] = useState('');
  const [token, setToken] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [responseMessage, setResponseMessage] = useState('');

  const invalidTokenMessage = 'Invalid or missing token. Please check your link.';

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

  // ✅ Strength derived from current input
  const strength = useMemo(() => scorePassword(newPassword), [newPassword]);

  // ✅ Require at least "Okay" (score >= 3)
  const isPasswordAcceptable = strength.score >= 3;

  const handleSubmit = useCallback(async (e) => {
    e.preventDefault();

    if (!newPassword) {
      setResponseMessage('Please enter a new password.');
      return;
    }

    if (!isPasswordAcceptable) {
      const msg = 'Password must be at least “Okay” strength before you can submit.';
      setResponseMessage(msg);
      toast.error(msg);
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
  }, [newPassword, token, isPasswordAcceptable]);

  return {
    // state
    newPassword,
    token,
    isSubmitting,
    responseMessage,
    invalidTokenMessage,

    // ✅ new exports
    strength,
    isPasswordAcceptable,

    // handlers
    handlePasswordChange,
    handleSubmit,
  };
}
