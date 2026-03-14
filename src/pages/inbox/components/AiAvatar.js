import React from 'react';
import { FaRobot } from 'react-icons/fa6';

export default function AiAvatar({ className = '' }) {
  return (
    <div className={`gc-ai-avatar ${className}`.trim()} aria-hidden="true">
      <FaRobot className="gc-ai-avatar__icon" />
    </div>
  );
}
