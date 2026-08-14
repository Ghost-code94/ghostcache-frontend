import { useState, useContext, useCallback, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AuthContext } from '../../context/AuthContext';
import { resolveApiBase } from '../../utils/runtimeConfig';

export function useLandingAuth() {
  const navigate = useNavigate();
  const location = useLocation();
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
  const [createResponseIsError, setCreateResponseIsError] = useState(false);
  const [loginResponseIsError, setLoginResponseIsError] = useState(false);
  const [isSubmittingCreate, setIsSubmittingCreate] = useState(false);
  const [isSubmittingLogin, setIsSubmittingLogin] = useState(false);

  useEffect(() => {
    const query = new URLSearchParams(location.search);
    const oauthError = query.get('oauth_error')?.trim();
    if (!oauthError) return;

    setLoginResponseMessage(oauthError);
    setLoginResponseIsError(true);
    setShowResendVerification(false);
    setShowLogin(true);

    // Do not replay a stale OAuth failure after a refresh, but preserve any
    // unrelated campaign or navigation parameters on the landing URL.
    query.delete('oauth_error');
    const remainingSearch = query.toString();
    navigate(
      {
        pathname: location.pathname,
        search: remainingSearch ? `?${remainingSearch}` : '',
        hash: location.hash,
      },
      { replace: true }
    );
  }, [location.hash, location.pathname, location.search, navigate]);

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
    const apiBase = resolveApiBase();
    const next = '/dashboard';
    window.location.href = `${apiBase}/auth/google?next=${encodeURIComponent(next)}`;
  }, []);

  const handleCreateAccount = useCallback(async (e) => {
    e.preventDefault();
    setCreateResponseMessage('');
    setCreateResponseIsError(false);
    setIsSubmittingCreate(true);
    try {
      const result = await signup(formData);
      if (result.success) {
        setShowCreateAccount(false);
        setLoginData((prev) => ({ ...prev, email: formData.email }));
        setLoginResponseMessage(
          result.message || 'Account created. Please verify your email, then log in.'
        );
        setLoginResponseIsError(false);
        setShowResendVerification(false);
        setShowLogin(true);
      } else {
        const msg = result.error || 'Failed to create account.';
        setCreateResponseMessage(msg);
        setCreateResponseIsError(true);
      }
    } catch (err) {
      console.error('Error during account creation:', err);
      setCreateResponseMessage('An error occurred. Please try again.');
      setCreateResponseIsError(true);
    } finally {
      setIsSubmittingCreate(false);
    }
  }, [signup, formData]);

  const handleLogin = useCallback(async (e) => {
    e.preventDefault();
    setLoginResponseMessage('');
    setLoginResponseIsError(false);
    setIsSubmittingLogin(true);
    setShowResendVerification(false);

    try {
      const result = await login(loginData);
      if (result.success) {
        setShowLogin(false);
        navigate('/dashboard');
      } else {
        const msg = result.error || 'Failed to login.';
        setLoginResponseMessage(msg);
        setLoginResponseIsError(true);
        if (result.error === 'unverified_email') {
          setShowResendVerification(true);
          setResendEmail(loginData.email);
        }
      }
    } catch (err) {
      console.error('Error during login:', err);
      setLoginResponseMessage('An error occurred. Please try again.');
      setLoginResponseIsError(true);
    } finally {
      setIsSubmittingLogin(false);
    }
  }, [login, loginData, navigate]);

  const handleResendVerification = useCallback(async () => {
    if (!resendEmail) {
      return;
    }
    try {
      const result = await resendVerificationEmail(resendEmail);
      if (result.success) {
        setShowResendVerification(false);
      }
    } catch (err) {
      console.error('Error resending verification email:', err);
    }
  }, [resendEmail, resendVerificationEmail]);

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
    createResponseIsError, loginResponseIsError,
    isSubmittingCreate, isSubmittingLogin,

    // handlers
    handleCreateInputChange,
    handleLoginInputChange,
    handleCreateAccount,
    handleLogin,
    handleResendVerification,
    handleGoogle,
  };
}
