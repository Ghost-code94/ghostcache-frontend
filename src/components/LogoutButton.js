// src/components/LogoutButton.js
import React, { useState } from 'react';
import { apiFetch } from '../utils/api';

function LogoutButton({ onLogout }) {
  const [loading, setLoading] = useState(false);

  const handleLogout = async () => {
    if (loading) return;
    setLoading(true);
    try {
      // NOTE: use the endpoint name without a leading slash because apiFetch builds `${apiUrl}/${endpoint}`
      const res = await apiFetch('logout', { method: 'POST' });

      // If apiFetch didn't throw, the request was 2xx
      onLogout?.();
    } catch (err) {
      // Treat 401 as success (already logged out). For other errors, you can show a toast.
      if (err && err.status === 401) {
        onLogout?.();
      } else {
        console.error('Logout failed:', err);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <button className="btn" onClick={handleLogout} disabled={loading}>
      {loading ? 'Logging out…' : 'Logout'}
    </button>
  );
}

export default LogoutButton;
