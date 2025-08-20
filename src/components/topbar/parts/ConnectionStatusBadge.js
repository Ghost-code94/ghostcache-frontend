// src/components/topbar/parts/ConnectionStatusBadge.jsx
import React from 'react';
import ConnectionStatus from './ConnectionStatus';

export default function ConnectionStatusBadge({ status }) {
  return <ConnectionStatus status={status} />;
}
