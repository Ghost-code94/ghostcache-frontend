// src/components/billing/CheckoutButton.js
import React, { useContext, useEffect, useState } from 'react';
import { AuthContext } from '../../context/AuthContext';
import { loadStripe } from '@stripe/stripe-js';
import { Loader2 } from 'lucide-react';
import { apiFetch } from '../../utils/api';

export default function CheckoutButton() {
  const { user } = useContext(AuthContext);
  const [loading, setLoading] = useState(false);
  const [stripePk, setStripePk] = useState(null);
  const [pkError, setPkError] = useState('');

  // Fetch publishable key at runtime from your backend (Option A)
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const cfg = await apiFetch('public-config'); // -> { stripePublishableKey: 'pk_...' }
        const pk =
          cfg?.stripePublishableKey ||
          cfg?.stripe_pk ||
          cfg?.stripe ||
          null;
        if (alive) setStripePk(pk);
      } catch (e) {
        if (alive) {
          setPkError('Unable to load Stripe configuration.');
          setStripePk(null);
        }
      }
    })();
    return () => { alive = false; };
  }, []);

  const handleCheckout = async () => {
    if (!user || user.hasSubscription || loading) return;
    setLoading(true);
    try {
      // 1) Create a Checkout Session first so we can see backend activity even if Stripe.js has issues
      const resp = await apiFetch('create-checkout-session', { method: 'POST' });
      const sessionId = resp?.data?.sessionId || resp?.sessionId || resp?.id;
      if (!sessionId) throw new Error('No sessionId returned from API');

      // 2) Resolve a publishable key: runtime config → window fallback → build-time env
      const pk =
        stripePk ||
        (typeof window !== 'undefined' && window.__STRIPE_PUBLISHABLE_KEY__) ||
        process.env.REACT_APP_STRIPE_PUBLISHABLE_KEY;

      if (!pk) throw new Error('Missing Stripe publishable key');

      // 3) Load Stripe and redirect
      const stripe = await loadStripe(pk);
      if (!stripe) throw new Error('Stripe.js failed to load (check CSP/ad blockers)');
      const { error } = await stripe.redirectToCheckout({ sessionId });
      if (error) throw error;
    } catch (err) {
      console.error('❌ checkout failed:', err);
      const msg = err?.message || 'Unexpected error';
      alert(`Failed to start checkout: ${msg}`);
    } finally {
      setLoading(false);
    }
  };

  const disabled = loading || !user || user.hasSubscription;

  return (
    <div className="flex justify-center">
      <button
        onClick={handleCheckout}
        disabled={disabled}
        className={`w-full flex items-center justify-center px-6 py-3 
          ${disabled 
            ? 'bg-gray-300 text-gray-600 cursor-not-allowed' 
            : 'bg-gradient-to-r from-blue-500 to-indigo-600 text-white hover:from-blue-600 hover:to-indigo-700'} 
          text-lg font-semibold rounded-xl shadow-lg transition`}
        title={pkError || undefined}
      >
        {loading 
          ? (<><Loader2 className="animate-spin w-5 h-5 mr-2" /> Processing...</>)
          : (user?.hasSubscription ? 'Subscribed' : 'Subscribe Now')}
      </button>
    </div>
  );
}
