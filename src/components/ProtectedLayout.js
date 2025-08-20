// src/components/ProtectedLayout.js
import React from 'react';
import { Outlet } from 'react-router-dom';
import TopBar from './topbar/TopBar';
import useConnectionStatus from './useConnectionStatus';

export default function ProtectedLayout() {
  const connectionStatus = useConnectionStatus(); // 'connected' | 'disconnected'

  return (
    <>
      <TopBar connectionStatus={connectionStatus} />
      <main>
        <Outlet />
      </main>
    </>
  );
}
