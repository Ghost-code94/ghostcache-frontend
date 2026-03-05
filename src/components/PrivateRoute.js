// src/components/PrivateRoute.js
import React, { useContext, useEffect, useRef, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';

export default function PrivateRoute({ children }) {
  const { user, loading, authKnown, refreshAuth } = useContext(AuthContext);
  const location = useLocation();
  const [recovering, setRecovering] = useState(false);
  const recheckStarted = useRef(false);

  useEffect(() => {
    if (loading || !authKnown || user || recheckStarted.current) return;
    if (typeof refreshAuth !== 'function') return;

    recheckStarted.current = true;
    setRecovering(true);
    Promise.resolve(refreshAuth({ strict: false }))
      .catch(() => {})
      .finally(() => {
        setRecovering(false);
      });
  }, [loading, authKnown, user, refreshAuth]);

  if (loading || !authKnown || recovering) return <div>Loading...</div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  return children;
}
