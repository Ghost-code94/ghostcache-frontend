import React from 'react';
import { useSearchParams } from 'react-router-dom';

export default function PaymentSuccess() {
  const [searchParams] = useSearchParams();
  const sessionId = searchParams.get('session_id');

  return (
    <div className="text-center mt-10">
      <h1 className="text-2xl font-bold">🎉 Payment Successful!</h1>
      <p>Your subscription has been activated.</p>
    </div>
  );
}
