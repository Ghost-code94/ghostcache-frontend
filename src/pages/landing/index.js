import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import Modal from 'react-modal';
import './LandingPage.css';
import AOS from 'aos';
import 'aos/dist/aos.css';
import 'react-toastify/dist/ReactToastify.css';

import { useLandingAuth } from './useLandingAuth';
import Hero from './sections/Hero';
import SleekNav from './sections/SleekNav';
import ProductPreviewStrip from './sections/ProductPreviewStrip';
import CTAButtons from './sections/CTAButtons';
import GoogleSignInButton from './components/GoogleSignInButton';
import CreateAccountModal from './modals/CreateAccountModal';
import LoginModal from './modals/LoginModal';
import Features from './sections/Features';

Modal.setAppElement('#root');

export default function LandingPage() {
  const state = useLandingAuth();

  const [googleBusy, setGoogleBusy] = useState(false);
  const onGoogleClick = useCallback(() => {
    if (googleBusy) return;
    setGoogleBusy(true);
    state.handleGoogle();
  }, [googleBusy, state]);

  useEffect(() => {
    document.body.classList.add('landing-body');
    return () => document.body.classList.remove('landing-body');
  }, []);

  useEffect(() => {
    AOS.init({
      duration: 650,
      easing: 'ease-out-cubic',
      once: true,
      disable: () => window.innerWidth < 768 || window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    });
  }, []);

  return (
    <div className="landing-page">
      <SleekNav
        onOpenCreate={() => state.setShowCreateAccount(true)}
        onOpenLogin={() => state.setShowLogin(true)}
      />

      <section id="home" className="home-container" data-aos="fade-in">
        <Hero />

        <CTAButtons
          onOpenCreate={() => state.setShowCreateAccount(true)}
          onOpenLogin={() => state.setShowLogin(true)}
        />

        <GoogleSignInButton
          onClick={onGoogleClick}
          size={40}
          isLoading={googleBusy}
          variant="full"
        />

        <ProductPreviewStrip />

        {/* 🔐 Legal links */}
        <div
          className="legal-links"
          data-aos="fade-up"
          data-aos-delay="150"
        >
          <Link to="/privacy">Privacy</Link>
          <span className="legal-sep">•</span>
          <Link to="/terms">Terms</Link>
        </div>
      </section>

      <Features />

      <div className="mobile-sticky-cta" aria-hidden="false">
        <button
          className="btn btn-primary animated-button"
          onClick={() => state.setShowCreateAccount(true)}
          aria-label="Open Create Account Modal"
        >
          Start free
        </button>
        <button
          className="btn btn-secondary animated-button"
          onClick={() => state.setShowLogin(true)}
          aria-label="Open Login Modal"
        >
          Log in
        </button>
      </div>

      <CreateAccountModal
        isOpen={state.showCreateAccount}
        onClose={() => state.setShowCreateAccount(false)}
        formData={state.formData}
        onChange={state.handleCreateInputChange}
        onSubmit={state.handleCreateAccount}
        isSubmitting={state.isSubmittingCreate}
        responseMessage={state.createResponseMessage}
      />

      <LoginModal
        isOpen={state.showLogin}
        onClose={() => state.setShowLogin(false)}
        loginData={state.loginData}
        onChange={state.handleLoginInputChange}
        onSubmit={state.handleLogin}
        isSubmitting={state.isSubmittingLogin}
        responseMessage={state.loginResponseMessage}
        showResend={state.showResendVerification}
        onResend={state.handleResendVerification}
      />
    </div>
  );
}
