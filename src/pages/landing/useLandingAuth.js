import { useState, useContext, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { AuthContext } from '../../context/AuthContext';

export function useLandingAuth() {
  const navigate = useNavigate();
  const { login, signup, resendVerificationEmail } = useContext(AuthContext);

  // modal visibility
  const [showLogin, setShowLogin] = useState(false);
  const [showCreateAccount, setShowCreateAccount] = useState(false);
  const [showResendVerification, setShowResendVerification] = useState(false);

  // forms
  const [formData, setFormData] = useState({ name: '', email: '', password: '' });
  const [loginData, setLoginData] = useState({ email: '', password: '' });
  const [resendEmail, setResendEmail] = useState('');

  // ui feedback
  const [createResponseMessage, setCreateResponseMessage] = useState('');
  const [loginResponseMessage, setLoginResponseMessage] = useState('');
  const [isSubmittingCreate, setIsSubmittingCreate] = useState(false);
  const [isSubmittingLogin, setIsSubmittingLogin] = useState(false);

  const handleCreateInputChange = useCallback((e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  }, []);

  const handleLoginInputChange = useCallback((e) => {
    const { name, value } = e.target;
    setLoginData((prev) => ({ ...prev, [name]: value }));
  }, []);

  // single Google handler (removed duplicate)
  const handleGoogle = useCallback(() => {
    const apiBase = process.env.REACT_APP_API_URL || '';
    const next = `${window.location.origin}/dashboard`;
    window.location.href = `${apiBase}/auth/google?next=${encodeURIComponent(next)}`;
  }, []);

  const handleCreateAccount = useCallback(async (e) => {
    e.preventDefault();
    setCreateResponseMessage('');
    setIsSubmittingCreate(true);
    try {
      const result = await signup(formData);
      if (result.success) {
        setShowCreateAccount(false);
        toast.success(result.message || 'Account created successfully! Check your email to verify.');
      } else {
        const msg = result.error || 'Failed to create account.';
        setCreateResponseMessage(msg);
        toast.error(msg);
      }
    } catch (err) {
      console.error('Error during account creation:', err);
      setCreateResponseMessage('An error occurred. Please try again.');
      toast.error('An error occurred. Please try again.');
    } finally {
      setIsSubmittingCreate(false);
    }
  }, [signup, formData]);

  const handleLogin = useCallback(async (e) => {
    e.preventDefault();
    setLoginResponseMessage('');
    setIsSubmittingLogin(true);
    setShowResendVerification(false);

    try {
      const result = await login(loginData);
      if (result.success) {
        setShowLogin(false);
        toast.success('Logged in successfully!');
        navigate('/dashboard');
      } else {
        const msg = result.error || 'Failed to login.';
        setLoginResponseMessage(msg);
        toast.error(msg);
        if (result.error === 'unverified_email') {
          setShowResendVerification(true);
          setResendEmail(loginData.email);
        }
      }
    } catch (err) {
      console.error('Error during login:', err);
      setLoginResponseMessage('An error occurred. Please try again.');
      toast.error('An error occurred. Please try again.');
    } finally {
      setIsSubmittingLogin(false);
    }
  }, [login, loginData, navigate]);

  const handleResendVerification = useCallback(async () => {
    if (!resendEmail) {
      toast.error('No email available to resend verification.');
      return;
    }
    try {
      const result = await resendVerificationEmail(resendEmail);
      if (result.success) {
        toast.success(result.message || 'Verification email sent.');
        setShowResendVerification(false);
      } else {
        toast.error(result.error || 'Failed to resend verification email.');
      }
    } catch (err) {
      console.error('Error resending verification email:', err);
      toast.error('An error occurred while resending the verification email.');
    }
  }, [resendEmail, resendVerificationEmail]);

  const toastInfo = useCallback((msg) => toast.info(msg), []);

  return {
    // state
    showLogin, setShowLogin,
    showCreateAccount, setShowCreateAccount,
    showResendVerification, setShowResendVerification,
    formData, setFormData,
    loginData, setLoginData,
    resendEmail, setResendEmail,

    // status
    createResponseMessage, setCreateResponseMessage,
    loginResponseMessage, setLoginResponseMessage,
    isSubmittingCreate, isSubmittingLogin,

    // handlers
    handleCreateInputChange,
    handleLoginInputChange,
    handleCreateAccount,
    handleLogin,
    handleResendVerification,
    handleGoogle,
    toastInfo,
  };
}
