// src/context/AuthContext.js

import React, { createContext, useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../utils/api'; // Make sure this has credentials: 'include' if using cookies
import { notify } from '../ui/toast';
import {
  getStorageOwner,
  purgeAccountScopedClientStorage,
  setStorageOwner,
} from '../utils/accountStorageIsolation';

export const AuthContext = createContext();

const AUTH_CHECK_TIMEOUT_MS = 5000;

const fetchAuthState = async () => {
  const controller = new AbortController();
  let timeoutId;
  const timeout = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      controller.abort();
      const error = new Error('Authentication check timed out');
      error.name = 'TimeoutError';
      error.errorCode = 'AUTH_CHECK_TIMEOUT';
      reject(error);
    }, AUTH_CHECK_TIMEOUT_MS);
  });

  try {
    return await Promise.race([
      apiFetch('user-info', {
        method: 'GET',
        suppressAuthToast: true,
        signal: controller.signal,
      }),
      timeout,
    ]);
  } finally {
    clearTimeout(timeoutId);
  }
};

// Utility function to normalize user data
const normalizeUser = (data) => {
  const userData = data.user || data;
  if (userData.id !== undefined && userData.id !== null) {
    return {
      id: userData.id,
      email: userData.email || null,
      isEmailVerified: userData.isEmailVerified,
      hasSubscription: userData.hasSubscription,
      planTier: userData.planTier || userData.tier || null,
      tier: userData.tier || userData.planTier || null,
      subscriptionId: userData.subscriptionId || null,
      entitlements: userData.entitlements || null,
      stripeCustomerId: userData.stripeCustomerId,
      avatarUrl: userData.avatarUrl,
      firstName: userData.firstName,
      lastName: userData.lastName,
      bio: userData.bio,
    };
  } else {
    return null;
  }
};

const mergeUserState = (previousUser, nextInput) => {
  const normalizedNext = normalizeUser(nextInput);
  if (!normalizedNext) return null;
  if (!previousUser || previousUser.id !== normalizedNext.id) return normalizedNext;

  return {
    ...previousUser,
    ...normalizedNext,
    hasSubscription:
      normalizedNext.hasSubscription !== undefined
        ? normalizedNext.hasSubscription
        : previousUser.hasSubscription,
    planTier: normalizedNext.planTier || previousUser.planTier || null,
    tier: normalizedNext.tier || previousUser.tier || null,
    subscriptionId: normalizedNext.subscriptionId || previousUser.subscriptionId || null,
    entitlements: normalizedNext.entitlements || previousUser.entitlements || null,
    stripeCustomerId: normalizedNext.stripeCustomerId || previousUser.stripeCustomerId || null,
  };
};

export const AuthProvider = ({ children }) => {
  const [user, setRawUser] = useState(null); 
  const [loading, setLoading] = useState(true); 
  const [authKnown, setAuthKnown] = useState(false);
  const authCheckSeq = useRef(0);
  const storageSyncSeq = useRef(0);
  const hadAuthenticatedRef = useRef(false);
  const navigate = useNavigate();

  const setUser = useCallback((next) => {
    if (typeof next === 'function') {
      setRawUser((prev) => {
        const computed = next(prev);
        if (computed == null) return null;
        return mergeUserState(prev, computed);
      });
      return;
    }
    if (next == null) {
      setRawUser(null);
      return;
    }
    setRawUser((prev) => mergeUserState(prev, next));
  }, []);

  // Check auth status & fetch user info
  const checkAuth = useCallback(async ({ strict = false } = {}) => {
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const requestSeq = ++authCheckSeq.current;
    setLoading(true);
    try {
      let lastError = null;
      for (let attempt = 1; attempt <= 3; attempt += 1) {
        try {
          const data = await fetchAuthState();
          const normalizedUser = normalizeUser(data);
          if (requestSeq !== authCheckSeq.current) return normalizedUser;
          setRawUser(normalizedUser);
          hadAuthenticatedRef.current = !!normalizedUser?.id;
          setAuthKnown(true);
          return normalizedUser;
        } catch (error) {
          lastError = error;
          if (error?.status === 401 || error?.errorCode === 'UNAUTHORIZED') {
            if (requestSeq !== authCheckSeq.current) return null;
            if (hadAuthenticatedRef.current) {
              notify.once(
                'session-expired-transition',
                'info',
                'session-expired',
                'Session expired. Please log in again.',
                120000
              );
              hadAuthenticatedRef.current = false;
            }
            setRawUser(null);
            setAuthKnown(true);
            return null;
          }
          const transient = !error?.status || error.status >= 500;
          if (!transient || attempt === 3) break;
          await sleep(250 * attempt);
        }
      }
      if (requestSeq !== authCheckSeq.current) return user || null;
      if (!strict) {
        // A temporary outage must not leave protected routes on an infinite loading screen.
        // Preserve an established user, or settle as anonymous until PrivateRoute rechecks.
        setAuthKnown(true);
        return user || null;
      }
      setRawUser(null);
      setAuthKnown(true);
      throw lastError || new Error('Failed to fetch auth state');
    } catch (error) {
      if (error?.status === 401 || error?.errorCode === 'UNAUTHORIZED') {
        if (requestSeq !== authCheckSeq.current) return null;
        if (hadAuthenticatedRef.current) {
          notify.once(
            'session-expired-transition',
            'info',
            'session-expired',
            'Session expired. Please log in again.',
            120000
          );
          hadAuthenticatedRef.current = false;
        }
        setRawUser(null);
        setAuthKnown(true);
        return null;
      }
      if (!strict) {
        if (requestSeq === authCheckSeq.current) setAuthKnown(true);
        return user || null;
      }
      if (requestSeq === authCheckSeq.current) setAuthKnown(true);
      throw error;
    } finally {
      if (requestSeq === authCheckSeq.current) {
        setLoading(false);
      }
    }
  }, [user]);

  // On mount, check authentication
  useEffect(() => {
    checkAuth({ strict: false }).catch(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Isolate browser storage per authenticated account.
  useEffect(() => {
    if (!authKnown) return;
    const currentUserId = user?.id != null ? String(user.id) : null;
    hadAuthenticatedRef.current = !!currentUserId;
    const seq = ++storageSyncSeq.current;
    (async () => {
      const owner = getStorageOwner();
      if (currentUserId) {
        // First login after this feature ships: clear potentially stale account-scoped keys.
        if (!owner || owner !== currentUserId) {
          await purgeAccountScopedClientStorage();
        }
        if (seq !== storageSyncSeq.current) return;
        setStorageOwner(currentUserId);
      } else if (owner) {
        await purgeAccountScopedClientStorage();
        if (seq !== storageSyncSeq.current) return;
        setStorageOwner(null);
      }
    })();
  }, [authKnown, user?.id]);

  // Log in
  const login = async (credentials) => {
    try {
      await apiFetch('login', {
        method: 'POST',
        body: credentials,
      });
      // Now that login is successful, re-check auth
      const authedUser = await checkAuth({ strict: true });
      if (!authedUser) {
        return { success: false, error: 'Unable to establish session. Please try again.' };
      }
      navigate('/dashboard');
      return { success: true };
    } catch (error) {
      // Ensure a failed login attempt never preserves a previous authenticated UI state.
      authCheckSeq.current += 1;
      setRawUser(null);
      setAuthKnown(true);
      setLoading(false);

      try {
        await apiFetch('logout', { method: 'POST' });
      } catch (_) {
        // Best effort only; server may already have no active session.
      }

      if (error.errorCode === 'UNVERIFIED_EMAIL') {
        return { success: false, error: 'unverified_email' };
      }
      return { success: false, error: error.message };
    }
  };

  // Sign up
  const signup = async (formData) => {
    try {
      const data = await apiFetch('create_account', {
        method: 'POST',
        body: formData,
      });
      // Account creation does not imply an authenticated session in email-verified flow.
      // Keep UI logged-out and let caller guide user to login after verification.
      authCheckSeq.current += 1;
      setRawUser(null);
      setAuthKnown(true);
      setLoading(false);
      return {
        success: true,
        message: data?.message || 'Account created successfully. Please verify your email before logging in.',
      };
    } catch (error) {
      return { success: false, error: error.message };
    }
  };

  // Log out
  const logout = async () => {
    const localSignOut = async () => {
      // Cancel in-flight auth checks so stale responses cannot restore user state.
      authCheckSeq.current += 1;
      setUser(null);
      setAuthKnown(true);
      setLoading(false);
      navigate('/', { replace: true });

      // Never block logout UX on client storage cleanup.
      purgeAccountScopedClientStorage()
        .then(() => setStorageOwner(null))
        .catch(() => setStorageOwner(null));
    };

    try {
      // Don't block UI indefinitely if network/proxy issues stall logout.
      await Promise.race([
        apiFetch('logout', { method: 'POST' }),
        new Promise((_, reject) => {
          setTimeout(() => reject(new Error('Logout request timed out')), 4000);
        }),
      ]);
    } catch (error) {
      console.error('AuthContext: Logout failed:', error.message);
    } finally {
      await localSignOut();
    }
  };

  // Resend email verification
  const resendVerificationEmail = async (email) => {
    try {
      const data = await apiFetch('resend_verification_email', {
        method: 'POST',
        body: { email },
      });
      return { success: true, message: data.message };
    } catch (error) {
      return { success: false, error: error.message };
    }
  };

  // Memoize value
  const contextValue = useMemo(
    () => ({
      user,
      setUser,
      loading,
      authKnown,
      refreshAuth: checkAuth,
      login,
      logout,
      signup,
      resendVerificationEmail,
    }),
    [user, setUser, loading, authKnown, checkAuth]
  );

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
};
