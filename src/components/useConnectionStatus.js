// src/components/useConnectionStatus.js
import { useEffect, useState } from 'react';

export default function useConnectionStatus() {
  const [status, setStatus] = useState(navigator.onLine ? 'connected' : 'disconnected');

  useEffect(() => {
    const on = () => setStatus('connected');
    const off = () => setStatus('disconnected');
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  return status;
}
