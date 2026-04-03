// src/components/billing/CheckoutButton.js
import React, { useContext, useState } from 'react';
import { AuthContext } from '../../context/AuthContext';
import { Loader2 } from 'lucide-react';
import { apiFetch } from '../../utils/api';

export default function CheckoutButton({ tier = 'pro' }) {
  const { user, refreshAuth } = useContext(AuthContext);
  const [loading, setLoading] = useState(false);

  const handleCheckout = async () => {
    if (!user || user.hasSubscription || loading) return;
    setLoading(true);
    try {
      const refreshedUser = await refreshAuth({ strict: false }).catch(() => user);
      if (refreshedUser?.hasSubscription) {
        return;
      }

      const resp = await apiFetch('create-checkout-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tier }),
      });

      const checkoutUrl = resp?.data?.checkoutUrl || resp?.checkoutUrl || null;
      if (!checkoutUrl) throw new Error('No checkout URL returned from API');

      window.location.assign(checkoutUrl);
    } catch (err) {
      console.error('❌ checkout failed:', err);
      await refreshAuth({ strict: false }).catch(() => {});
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
      >
        {loading
          ? (<><Loader2 className="animate-spin w-5 h-5 mr-2" /> Processing...</>)
          : label}
      </button>
    </div>
  );
}
