import React, { useId, useState } from 'react';
import './GoogleSignInButton.css';

export default function GoogleSignInButton({
  onClick,
  variant = 'icon',        // 'icon' | 'full'
  size = 40,               // diameter for icon variant
  label = 'Continue with Google',
  isLoading: isLoadingProp = false,
  disabled = false,
  className = '',
}) {
  const [isBusy, setIsBusy] = useState(false);
  const isLoading = isLoadingProp || isBusy;
  const titleId = useId();
  const isFull = variant === 'full';

  const handleClick = async (e) => {
    if (disabled || isLoading) return;
    try {
      const maybePromise = onClick?.(e);
      if (maybePromise?.then) {
        setIsBusy(true);
        await maybePromise;
      }
    } finally {
      setIsBusy(false);
    }
  };

  const classes =
    `reset-btn google-btn ${isFull ? 'google-btn--full' : 'google-btn--icon'} ${className}`.trim();

  // Icon variant gets explicit square size for perfect circle
  const btnStyle = isFull ? undefined : { width: `${size}px`, height: `${size}px` };

  // Icon size stays proportionate
  const iconPx = isFull ? 20 : Math.round(size * 0.6);

  return (
    <button
      type="button"
      className={classes}
      style={btnStyle}
      onClick={handleClick}
      aria-label={isFull ? undefined : label}
      disabled={disabled || isLoading}
    >
      <svg
        viewBox="0 0 533.5 544.3"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-labelledby={titleId}
        className={`google-icon ${isFull ? 'google-icon--inline' : 'google-icon--abs'}`}
        width={iconPx}
        height={iconPx}
        focusable="false"
        preserveAspectRatio="xMidYMid meet"
      >
        <title id={titleId}>Google</title>
        <path fill="#4285f4" d="M533.5 278.4c0-17.4-1.6-34.1-4.7-50.3H272v95.2h146.9c-6.3 34-25 62.8-53.4 82.1v68.2h86.2c50.5-46.5 81.8-115 81.8-195.2z"/>
        <path fill="#34a853" d="M272 544.3c72.1 0 132.7-23.8 176.9-64.6l-86.2-68.2c-23.9 16-54.6 25.4-90.7 25.4-69.7 0-128.8-47-150-110.1H32.6v69.4C76.3 482.3 168.6 544.3 272 544.3z"/>
        <path fill="#fbbc04" d="M122 326.8c-10.4-30.9-10.4-64 0-94.9V162.5H32.6c-45.4 90.8-45.4 198.5 0 289.2L122 326.8z"/>
        <path fill="#ea4335" d="M272 107.7c39.2-.6 77 13.8 105.9 40.5l78.9-78.9C404.5 25.2 340 0 272 0 168.6 0 76.3 62 32.6 162.5l89.4 69.4C143.2 154.7 202.3 107.7 272 107.7z"/>
      </svg>

      {isFull && <span className="google-btn__label">{label}</span>}
      {isLoading && <span className="google-spinner" aria-hidden="true" />}
    </button>
  );
}
