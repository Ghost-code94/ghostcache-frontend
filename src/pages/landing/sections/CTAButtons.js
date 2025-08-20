import React from 'react';

export default function CTAButtons({ onOpenCreate, onOpenLogin }) {
  return (
    <>
      <button
        className="btn btn-primary animated-button"
        onClick={onOpenCreate}
        data-aos="fade-up"
        data-aos-delay="500"
        aria-label="Open Create Account Modal"
      >
        Create Account
      </button>

      <button
        className="btn btn-secondary animated-button"
        onClick={onOpenLogin}
        data-aos="fade-up"
        data-aos-delay="700"
        aria-label="Open Login Modal"
      >
        Log in
      </button>
    </>
  );
}
