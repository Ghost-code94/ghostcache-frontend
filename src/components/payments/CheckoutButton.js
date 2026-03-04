// src/components/billing/CheckoutButton.js
import React, { useContext, useEffect, useState } from 'react';
import { AuthContext } from '../../context/AuthContext';
import { loadStripe } from '@stripe/stripe-js';
import { Loader2 } from 'lucide-react';
import { apiFetch } from '../../utils/api';

export default function CheckoutButton({ tier = 'pro' }) {
  const { user } = useContext(AuthContext);
  const [loading, setLoading] = useState(false);
  const [stripePk, setStripePk] = useState(null);
  const [pkError, setPkError] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const cfg = await apiFetch('public-config');
        const pk = cfg?.stripePublishableKey || cfg?.stripe_pk || cfg?.stripe || null;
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
      const resp = await apiFetch('create-checkout-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tier }), // ✅ send tier
      });

      const sessionId = resp?.data?.sessionId || resp?.sessionId || resp?.id;
      if (!sessionId) throw new Error('No sessionId returned from API');

      const pk =
        stripePk ||
        (typeof window !== 'undefined' && window.__STRIPE_PUBLISHABLE_KEY__) ||
        import.meta.env.REACT_APP_STRIPE_PUBLISHABLE_KEY;

      if (!pk) throw new Error('Missing Stripe publishable key');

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

  const label = user?.hasSubscription
    ? 'Subscribed'
    : `Subscribe to ${tier.charAt(0).toUpperCase() + tier.slice(1)}`;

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
          : label}
      </button>
    </div>
  );
}
