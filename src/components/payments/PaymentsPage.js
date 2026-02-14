// src/components/payments/PaymentsPage.js
import React, { useContext, useMemo, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { CreditCard, Check } from 'lucide-react';
import { AuthContext } from '../../context/AuthContext';
import CancelSubscriptionButton from './CancelSubscriptionButton';
import CheckoutButton from '../billing/CheckoutButton';
import './PaymentsPage.css';

const TIERS = [
  {
    key: 'basic',
    name: 'Basic',
    price: 4.99,
    blurb: 'Great for getting started.',
    bullets: [
      'Upload video content',
      'Early access to new features',
    ],
    highlight: false,
  },
  {
    key: 'pro',
    name: 'Pro',
    price: 9.99,
    blurb: 'For creators who want more.',
    bullets: [
      'Everything in Basic',
      'Higher limits and premium features',
    ],
    highlight: true,
  },
  {
    key: 'business',
    name: 'Business',
    price: 19.99,
    blurb: 'Teams and heavy usage.',
    bullets: [
      'Everything in Pro',
      'Highest limits + priority support',
    ],
    highlight: false,
  },
];

export default function PaymentsPage() {
  const { user } = useContext(AuthContext);
  const [selectedTier, setSelectedTier] = useState('pro');

  // If you add user.planTier later, this will automatically pick it up.
  const userTier = (user?.planTier || user?.tier || '').toLowerCase(); // optional, safe
  const hasSubscription = !!user?.hasSubscription;

  const handleCanceled = () => window.location.reload();

  const currentTierKey = useMemo(() => {
    if (!hasSubscription) return null;
    // If backend starts returning planTier, use it. Otherwise treat “subscribed” as unknown.
    if (userTier === 'basic' || userTier === 'pro' || userTier === 'business') return userTier;
    return null;
  }, [hasSubscription, userTier]);

  return (
    <div className="paymentsPage min-h-screen bg-gray-50">
      <div className="h-16 w-full" />

      <div className="flex items-center justify-center p-4">
        <div className="bg-white p-8 rounded-2xl shadow-2xl max-w-3xl w-full mt-8">
          <div className="flex justify-center mb-6">
            <CreditCard className="w-12 h-12 text-blue-600" />
          </div>

          <h2 className="text-3xl font-extrabold text-gray-900 mb-2 text-center">
            Choose your plan
          </h2>
          <p className="text-gray-500 text-center mb-8">
            Upgrade anytime. Business includes Pro features.
          </p>

          <div className="grid gap-4 sm:grid-cols-3 mb-8">
            {TIERS.map(t => {
              const isSelected = selectedTier === t.key;
              const isCurrent = currentTierKey === t.key;

              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setSelectedTier(t.key)}
                  className={[
                    'text-left p-5 rounded-2xl border transition shadow-sm',
                    isSelected ? 'border-blue-600 ring-2 ring-blue-200' : 'border-gray-200 hover:border-gray-300',
                    t.highlight ? 'bg-gradient-to-b from-blue-50 to-white' : 'bg-white',
                  ].join(' ')}
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className="text-lg font-bold text-gray-900">{t.name}</div>
                    {isCurrent && (
                      <span className="text-xs px-2 py-1 rounded-full bg-green-100 text-green-700">
                        Current
                      </span>
                    )}
                  </div>

                  <div className="text-gray-500 text-sm mb-3">{t.blurb}</div>

                  <div className="mb-4">
                    <span className="text-3xl font-extrabold text-gray-900">
                      ${t.price.toFixed(2)}
                    </span>
                    <span className="text-gray-500">/month</span>
                  </div>

                  <ul className="space-y-2">
                    {t.bullets.map((b, i) => (
                      <li key={i} className="flex items-start text-sm text-gray-700">
                        <Check className="w-4 h-4 mt-0.5 text-green-500" />
                        <span className="ml-2">{b}</span>
                      </li>
                    ))}
                  </ul>
                </button>
              );
            })}
          </div>

          {/* Subscribe button for the selected tier */}
          <CheckoutButton tier={selectedTier} />

          <div className="mt-6">
            <Outlet />
          </div>

          <div className="mt-6">
            <CancelSubscriptionButton onCanceled={handleCanceled} />
          </div>
        </div>
      </div>
    </div>
  );
}
