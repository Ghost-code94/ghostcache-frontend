// src/context/AuthContext.js

import React, { createContext, useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../utils/api'; // ensure credentials: 'include' if using cookies
import { lockPrivateKey } from '../crypto/e2eeKeys'; // wipe in-memory key only (not storage)

export const AuthContext = createContext();

// E2EE keys we must preserve across logout/login cycles
const E2EE_KEYS = [
  'e2ee:skpw:box',
  'e2ee:skpw:nonce',
  'e2ee:skpw:salt',
  'e2ee:skpw2:box',
  'e2ee:skpw2:iv',
  'e2ee:skpw2:salt',
  'e2ee:skpw2:iter',
  'e2ee:pub',
];

const snapshotE2EE = () => {
  const snap = {};
  try {
    for (const k of E2EE_KEYS) {
      const v = localStorage.getItem(k);
      if (v != null) snap[k] = v;
    }
  } catch (_) {}
  return snap;
};

const restoreE2EE = (snap) => {
  if (!snap) return;
  try {
    for (const [k, v] of Object.entries(snap)) {
      if (v != null) localStorage.setItem(k, v);
    }
  } catch (_) {}
};

// Utility function to normalize user data
const normalizeUser = (data) => {
  const userData = data.user || data;
  if (userData.id && userData.email) {
    return {
      id: userData.id,
      email: userData.email,
      isEmailVerified: userData.isEmailVerified,
      hasSubscription: userData.hasSubscription,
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

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null); 
  const [loading, setLoading] = useState(true); 
  const navigate = useNavigate();

  // Check auth status & fetch user info
  const checkAuth = async () => {
    try {
      const data = await apiFetch('user-info', { method: 'GET' });
      const normalizedUser = normalizeUser(data);
      setUser(normalizedUser);
    } catch (error) {
      if (error.status === 401 || error.errorCode === 'UNAUTHORIZED') {
        setUser(null);
      } else {
        setUser(null);
      }
    } finally {
      setLoading(false);
    }
  };

  // On mount, check authentication
  useEffect(() => {
    checkAuth();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Log in
  const login = async (credentials) => {
    try {
      await apiFetch('login', {
        method: 'POST',
        body: credentials,
      });
      await checkAuth();
      navigate('/dashboard');
      return { success: true };
    } catch (error) {
      if (error.errorCode === 'UNVERIFIED_EMAIL') {
        return { success: false, error: 'unverified_email' };
      }
      return { success: false, error: error.message };
    }
  };

  // Sign up
  const signup = async (formData) => {
    try {
      await apiFetch('create_account', {
        method: 'POST',
        body: formData,
      });
      await checkAuth();
      navigate('/dashboard');
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  };

  // Log out (preserve E2EE wrapped key material)
  const logout = async () => {
    // 1) Snapshot E2EE items that should persist across sessions on this device
    const e2eeSnap = snapshotE2EE();

    try {
      await apiFetch('logout', { method: 'POST' });
    } catch (error) {
      // Even if the network/API fails, continue to local logout UX
      console.error('AuthContext: Logout failed:', error?.message || error);
    } finally {
      // 2) Wipe the in-memory private key, but keep wrapped key in storage
      try { lockPrivateKey(); } catch (_) {}

      // 3) Restore E2EE items in case any other code cleared localStorage
      restoreE2EE(e2eeSnap);

      // 4) Clear app auth state & route to login
      setUser(null);
      navigate('/login');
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
      login,
      logout,
      signup,
      resendVerificationEmail,
    }),
    [user, loading]
  );

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
};
