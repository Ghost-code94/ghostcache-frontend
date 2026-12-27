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
      const queued = data.data || data;
      let status = queued.status || 'queued';
      if (queued.statusUrl) {
        const path = new URL(queued.statusUrl, window.location.origin)
          .pathname
          .replace(/^\/api\//, '');
        for (let attempt = 0; attempt < 15 && !['succeeded', 'failed', 'dead_lettered'].includes(status); attempt += 1) {
          await new Promise((resolve) => setTimeout(resolve, 2000));
          const current = await apiFetch(path, { suppressAuthToast: true });
          status = current.data?.status || current.status || status;
          if (status === 'failed' || status === 'dead_lettered') {
            throw new Error(current.data?.error || 'Subscription cancellation failed');
          }
        }
      }
      alert(
        status === 'succeeded'
          ? 'Subscription canceled.'
          : 'Subscription cancellation is queued and will finish shortly.'
      );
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
