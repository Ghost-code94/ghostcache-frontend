// src/App.js
import React, { lazy, Suspense, useEffect } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { ToastContainer, toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

import LandingPage from './pages/landing';
import Dashboard from './components/Dashboard';

// 🔐 add this:
import { initKeyStorage } from './crypto/e2eeKeys.js';

const OpenAiQuery         = lazy(() => import('./pages/openai-query'));
const MindMapPage         = lazy(() => import('./pages/mindmap'));
const AcceptedConnections = lazy(() => import('./pages/accepted-connections'));
const PaymentsPage        = lazy(() => import('./components/payments/PaymentsPage'));
const CheckoutButton      = lazy(() => import('./components/payments/CheckoutButton'));
const PaymentSuccess      = lazy(() => import('./components/payments/PaymentSuccess'));
const PaymentCancelled    = lazy(() => import('./components/payments/PaymentCancelled'));
const Inbox               = lazy(() => import('./pages/inbox'));
const UploadStory         = lazy(() => import('./pages/UploadStory'));
const ResetPasswordPage   = lazy(() => import('./pages/reset-password'));
const ConnectionRequests  = lazy(() => import('./pages/ConnectionRequests'));
const StoryViewer         = lazy(() => import('./pages/StoryViewer'));
const SearchResultsPage   = lazy(() => import('./pages/search-results'));
const ProfilePage         = lazy(() => import('./pages/profile'));
const UserProfilePage     = lazy(() => import('./pages/user-profile'));
const SharedFeedPage      = lazy(() => import('./pages/shared-feed'));
const UserFeedPage        = lazy(() => import('./pages/user-feed'));
const PublicMindMapPage   = lazy(() => import('./pages/mindmap/PublicMindMapPage'));
const PrivateRoute        = lazy(() => import('./components/PrivateRoute'));
const ProtectedLayout     = lazy(() => import('./components/ProtectedLayout'));
const Login               = lazy(() => import('./pages/login'));

export default function App() {
  useEffect(() => {
    // Initialize persistent IndexedDB storage + migrate any legacy localStorage blobs.
    initKeyStorage().catch(() => { /* best-effort */ });

    // Optional: nudge users if storage isn’t persisted (helps avoid eviction).
    // (async () => {
    //   if (navigator?.storage?.persisted) {
    //     const persisted = await navigator.storage.persisted();
    //     if (!persisted) {
    //       toast.info('Tip: enable persistent storage to keep your E2EE keys safe.', {
    //         containerId: 'root-toaster',
    //       });
    //     }
    //   }
    // })();
  }, []);

  return (
    <div>
      <ToastContainer
        containerId="root-toaster"
        position="top-right"
        newestOnTop
        closeOnClick
        pauseOnFocusLoss
        draggable
        pauseOnHover
        style={{ zIndex: 2147483647 }}
      />

      <Suspense fallback={<div>Loading…</div>}>
        <Routes>
          {/* Public */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<Login />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/maps/view/:token" element={<PublicMindMapPage />} />

          {/* Protected */}
          <Route
            element={
              <PrivateRoute>
                <ProtectedLayout />
              </PrivateRoute>
            }
          >
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/feed/:id" element={<UserFeedPage />} />
            <Route path="/accepted-connections" element={<AcceptedConnections />} />
            <Route path="/shared-feed/:userId" element={<SharedFeedPage />} />
            <Route path="/profile/:id" element={<ProfilePage />} />
            <Route path="/connection-requests" element={<ConnectionRequests />} />
            <Route path="/search-results" element={<SearchResultsPage />} />
            <Route path="/account/:id" element={<UserProfilePage />} />
            <Route path="/user-profile" element={<UserProfilePage />} />
            <Route path="/inbox" element={<Inbox />} />
            <Route path="/upload-story" element={<UploadStory />} />
            <Route path="/stories/:id" element={<StoryViewer />} />
            <Route path="/mindmap" element={<MindMapPage />} />
            <Route path="/payments" element={<PaymentsPage />}>
              <Route index element={<CheckoutButton />} />
              <Route path="success" element={<PaymentSuccess />} />
              <Route path="cancelled" element={<PaymentCancelled />} />
            </Route>
            <Route path="/openai" element={<OpenAiQuery />} />
          </Route>

          {/* Catch-all */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </div>
  );
}
