// src/components/payments/PaymentsPage.js
import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { CreditCard, Check } from 'lucide-react';
import { AuthContext } from '../../context/AuthContext';
import CancelSubscriptionButton from './CancelSubscriptionButton';
import CheckoutButton from './CheckoutButton';
import './PaymentsPage.css';

const TIERS = [
  {
    key: 'starter',
    name: 'Starter',
    price: 4.99,
    blurb: 'Great for getting started.',
    bullets: ['Encryption Key Backup', 'Early Access to New Features', 'Image Upload', 'Up to 3 AI Collaborative Maps', 'Access to GhostCache AI'],
    highlight: false,
  },
  {
    key: 'pro',
    name: 'Pro',
    price: 9.99,
    blurb: 'For creators who want more.',
    bullets: ['Everything in Starter', 'Unlimited Collaborative Maps', 'Up to 10 Connections'],
    highlight: true,
  },
  {
    key: 'business',
    name: 'Business',
    price: 19.99,
    blurb: 'Teams and heavy usage.',
    bullets: ['Everything in Pro', 'Video Upload', 'Unlimited Connections'],
    highlight: false,
  },
];

export default function PaymentsPage() {
  const { user, refreshAuth } = useContext(AuthContext);
  const [selectedTier, setSelectedTier] = useState('pro');
  const refreshStarted = useRef(false);

  useEffect(() => {
    if (refreshStarted.current) return;
    refreshStarted.current = true;
    refreshAuth({ strict: false }).catch(() => {});
  }, [refreshAuth]);

  const userTier = (user?.planTier || user?.tier || '').toLowerCase();
  const hasSubscription = !!user?.hasSubscription;

  const handleCanceled = () => window.location.reload();

  const currentTierKey = useMemo(() => {
    if (!hasSubscription) return null;
    if (userTier === 'basic' || userTier === 'pro' || userTier === 'business') return userTier;
    return null;
  }, [hasSubscription, userTier]);

  return (
    <div className="paymentsPage">
      <div className="h-16 w-full" />

      <div className="paymentsWrap">
        <div className="paymentsShell">
          <div className="paymentsHeader">
            <div className="paymentsIconWrap">
              <CreditCard className="paymentsIcon" />
            </div>

            <h2 className="paymentsTitle">Choose your plan</h2>
            <p className="paymentsSubtitle">
              Upgrade anytime. Business includes Pro features.
            </p>
          </div>

          <div className="tierGrid" role="list">
            {TIERS.map((t) => {
              const isSelected = selectedTier === t.key;
              const isCurrent = currentTierKey === t.key;

              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setSelectedTier(t.key)}
                  className={[
                    'tierCard',
                    isSelected ? 'isSelected' : '',
                    isCurrent ? 'isCurrent' : '',
                    t.highlight ? 'isHighlight' : '',
                  ].join(' ')}
                >
                  <div className="tierTop">
                    <div className="tierName">{t.name}</div>
                    {isCurrent && <span className="tierChip">Current</span>}
                  </div>

                  <div className="tierBlurb">{t.blurb}</div>

                  <div className="tierPriceRow">
                    <span className="tierAmount">${t.price.toFixed(2)}</span>
                    <span className="tierPer">/month</span>
                  </div>

                  <ul className="tierBullets">
                    {t.bullets.map((b, i) => (
                      <li key={i} className="tierBullet">
                        <Check className="tierCheck" />
                        <span className="tierBulletText">{b}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="tierHint">
                    {t.key === 'business'
                      ? 'Best for teams and heavy usage'
                      : t.key === 'pro'
                        ? 'Most popular for solo builders'
                        : 'Good starter plan'}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="paymentsActions">
            <CheckoutButton tier={selectedTier} />
            <CancelSubscriptionButton onCanceled={handleCanceled} />
          </div>

          {/* Success/cancel nested routes can still render here */}
          <div className="paymentsOutlet">
            <Outlet />
          </div>
        </div>
      </div>
    </div>
  );
}
