// src/components/topbar/parts/ConnectionStatusBadge.jsx
import React from 'react';
import ConnectionStatus from '../../../ConnectionStatus';

export default function ConnectionStatusBadge({ status }) {
  return (
    <div className="gc-topbar__conn">
      <ConnectionStatus status={status} />
    </div>
  );
}
