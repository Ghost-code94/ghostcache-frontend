// src/components/payments/CancelSubscriptionButton.js
import React, { useContext, useState } from 'react';
import { AuthContext } from '../../context/AuthContext';
import { Loader2 } from 'lucide-react';
import { apiFetch } from '../../utils/api';

export default function CancelSubscriptionButton({ onCanceled }) {
  const { user } = useContext(AuthContext);
  const [loading, setLoading] = useState(false);

  const handleCancel = async () => {
    if (!user?.hasSubscription) return;
    if (!window.confirm('Are you sure you want to cancel your subscription?')) return;

    setLoading(true);
    try {
      const data = await apiFetch('cancel-subscription', {
        method: 'POST',
        json: {},
      });
      alert('Subscription canceled. Status: ' + (data.data?.status || data.status));
      onCanceled?.(); // allow parent to refresh user-info
    } catch (err) {
      console.error('❌ cancel failed', err);
      alert('Failed to cancel — check console for details');
    } finally {
      setLoading(false);
    }
  };

  return (
    <button
      onClick={handleCancel}
      disabled={!user?.hasSubscription || loading}
      className={`w-full mt-4 flex items-center justify-center px-6 py-3 
        ${loading || !user?.hasSubscription
          ? 'bg-gray-300 text-gray-600 cursor-not-allowed'
          : 'bg-red-500 text-white hover:bg-red-600'} 
        text-lg font-semibold rounded-xl shadow-lg transition`}
    >
      {loading 
        ? <><Loader2 className="animate-spin w-5 h-5 mr-2"/> Cancelling…</> 
        : 'Cancel Subscription'}
    </button>
  );
}
