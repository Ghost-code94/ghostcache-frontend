// src/components/payments/PaymentsPage.js
import React, { useContext } from 'react';
import { Outlet } from 'react-router-dom';
import { CreditCard } from 'lucide-react';
import { AuthContext } from '../../context/AuthContext';
import CancelSubscriptionButton from './CancelSubscriptionButton';
import './PaymentsPage.css';

export default function PaymentsPage() {
  const { user } = useContext(AuthContext);

  // once the cancel API succeeds, reload so user.hasSubscription updates
  const handleCanceled = () => {
    window.location.reload();
  };

  return (
    <div className="paymentsPage min-h-screen bg-gray-50">
      {/* Spacer to offset fixed top bar height (e.g., h-16) */}
      <div className="h-16 w-full" />

      {/* Center content below spacer */}
      <div className="flex items-center justify-center p-4">
        <div className="bg-white p-8 rounded-2xl shadow-2xl max-w-md w-full mt-8">
          <div className="flex justify-center mb-6">
            <CreditCard className="w-12 h-12 text-blue-600" />
          </div>
          <h2 className="text-3xl font-extrabold text-gray-900 mb-2 text-center">
            Premium Subscription
          </h2>
          <p className="text-gray-500 text-center mb-8">
            Unlock all features and regular updates.
          </p>

          <ul className="space-y-4 mb-8">
            <li className="flex items-start">
              <span className="mt-1 text-green-500">✓</span>
              <span className="ml-3 text-gray-700">Unlimited access to upload video content</span>
            </li>
            <li className="flex items-start">
              <span className="mt-1 text-green-500">✓</span>
              <span className="ml-3 text-gray-700">Early access to new features</span>
            </li>
          </ul>

          <div className="text-center mb-6">
            <span className="text-5xl font-extrabold text-gray-900">$1.00</span>
            <span className="text-xl text-gray-500">/month</span>
          </div>

          {/* Optional nested routes */}
          <Outlet />

          {/* Cancel button only enables when user.hasSubscription === true */}
          <CancelSubscriptionButton onCanceled={handleCanceled} />
        </div>
      </div>
    </div>
  );
}
