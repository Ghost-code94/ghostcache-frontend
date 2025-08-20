import React, { useEffect, useState, useCallback } from 'react'; // + useState/useCallback
import Modal from 'react-modal';
import './LandingPage.css';
import AOS from 'aos';
import 'aos/dist/aos.css';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

import { useLandingAuth } from './useLandingAuth';
import Hero from './sections/Hero';
import CTAButtons from './sections/CTAButtons';
import GoogleSignInButton from './components/GoogleSignInButton';
import FixedQuickButtons from './components/FixedQuickButtons';
import CreateAccountModal from './modals/CreateAccountModal';
import LoginModal from './modals/LoginModal';

Modal.setAppElement('#root');

export default function LandingPage() {
  const state = useLandingAuth();

  // --- NEW: prevent double clicks while redirecting ---
  const [googleBusy, setGoogleBusy] = useState(false);
  const onGoogleClick = useCallback(() => {
    if (googleBusy) return;        // ignore repeats
    setGoogleBusy(true);
    // if handleGoogle is synchronous (redirect), this still blocks extra clicks
    state.handleGoogle();
  }, [googleBusy, state]);
  // ----------------------------------------------------

  useEffect(() => {
    AOS.init({ duration: 1000, easing: 'ease-in-out' });
  }, []);

  return (
    <div className="landing-page">
      <ToastContainer />

      <section id="home" className="home-container" data-aos="fade-in">
        <Hero />
        <CTAButtons
          onOpenCreate={() => state.setShowCreateAccount(true)}
          onOpenLogin={() => state.setShowLogin(true)}
        />

        {/* Hover grows to a larger icon via CSS; disabled while busy */}
        <GoogleSignInButton
          onClick={onGoogleClick}
          size={40}               // base size
          isLoading={googleBusy}  // blocks double taps
          variant="icon"
        />
      </section>

      <FixedQuickButtons
        onChat={() => state.toastInfo('Chat feature coming soon!')}
        onSupport={() => state.toastInfo('Support feature coming soon!')}
      />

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
