import { useState, useContext, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { AuthContext } from '../../context/AuthContext';
import { apiFetch } from '../../utils/api';

export function useLogin() {
  const [loginData, setLoginData] = useState({ email: '', password: '' });
  const [responseMessage, setResponseMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [resetInFlight, setResetInFlight] = useState(false); // tracks if the *reset* action is running

  const navigate = useNavigate();
  const { login: authLogin } = useContext(AuthContext);

  const handleChange = useCallback((e) => {
    const { name, value } = e.target;
    setLoginData((prev) => ({ ...prev, [name]: value }));
  }, []);

  const handleSubmit = useCallback(async (e) => {
    e.preventDefault();
    setResponseMessage('');
    setIsSubmitting(true);

    try {
      const result = await authLogin(loginData);
      if (result.success) {
        toast.success('Logged in successfully!');
        navigate('/dashboard');
      } else {
        const msg = result.error || 'Failed to login.';
        setResponseMessage(msg);
        toast.error(msg);
      }
    } catch (error) {
      const msg = error.message || 'An error occurred. Please try again.';
      setResponseMessage(msg);
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  }, [authLogin, loginData, navigate]);

  const handlePasswordReset = useCallback(async () => {
    setResponseMessage('');
    setIsSubmitting(true);
    setResetInFlight(true);

    try {
      const response = await apiFetch('password-reset', {
        method: 'POST',
        body: { email: loginData.email },
      });
      toast.success(response.message || 'If the email exists, a password reset link has been sent.');
    } catch (error) {
      const msg = error.message || 'An error occurred. Please try again.';
      setResponseMessage(msg);
      toast.error(msg);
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
