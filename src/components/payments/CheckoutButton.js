// src/components/billing/CheckoutButton.js
import React, { useContext, useState } from 'react';
import { AuthContext } from '../../context/AuthContext';
import { loadStripe } from '@stripe/stripe-js';
import { Loader2 } from 'lucide-react';
import { apiFetch } from '../../utils/api';

const stripePromise = loadStripe(process.env.REACT_APP_STRIPE_PUBLISHABLE_KEY);

export default function CheckoutButton() {
  const { user } = useContext(AuthContext);
  const [loading, setLoading] = useState(false);

  const handleCheckout = async () => {
    if (!user || user.hasSubscription || loading) return;
    setLoading(true);
    try {
      const stripe = await stripePromise;
      if (!stripe) throw new Error('Stripe failed to load');

      // NOTE: endpoint name only; apiFetch will prefix with REACT_APP_API_URL
      const resp = await apiFetch('create-checkout-session', { method: 'POST' });

      // Your API typically returns { data: { sessionId } } via ApiResponse
      const sessionId =
        resp?.data?.sessionId || resp?.sessionId || resp?.id;

      if (!sessionId) {
        throw new Error('No sessionId returned from API');
      }

      const { error } = await stripe.redirectToCheckout({ sessionId });
      if (error) throw error;
    } catch (err) {
      console.error('❌ checkout failed:', err);
      alert('Failed to start checkout — please try again.');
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
      >
        {loading 
          ? (<><Loader2 className="animate-spin w-5 h-5 mr-2" /> Processing...</>)
          : (user?.hasSubscription ? 'Subscribed' : 'Subscribe Now')}
      </button>
    </div>
  );
}
