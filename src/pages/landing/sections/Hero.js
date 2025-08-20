import React from 'react';
import ghcacheImage from '../../../assets/ghostcachelogo_new.png';

export default function Hero() {
  return (
    <h1 className="welcome-message" data-aos="fade-up">
      <img src={ghcacheImage} alt="ghcache logo" className="ghcache-logo" />
    </h1>
  );
}
