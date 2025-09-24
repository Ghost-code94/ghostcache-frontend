import React, { lazy, Suspense, useEffect, useContext, useRef } from 'react';
import { AuthContext } from './context/AuthContext';
import { ensureMessagingKey } from './crypto/e2eeKeys';
import { Routes, Route, Navigate } from 'react-router-dom';
import LandingPage from './pages/landing';
import Dashboard from './components/Dashboard';
import { ToastContainer, toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

const E2EE_MODE = (process.env.REACT_APP_E2EE_MODE || 'auto').toLowerCase();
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
  const { user } = useContext(AuthContext);
  const ranThisSession = useRef(false);

  useEffect(() => {
    if (!user || E2EE_MODE === 'off') return;
    if (ranThisSession.current) return;
    ranThisSession.current = true;

    // Don’t swallow: if setup is needed, show a sticky CTA toast the user can click
    ensureMessagingKey(user).catch((err) => {
      console.warn('E2EE not set up yet:', err);
      toast.info('Enable end-to-end encryption on this device (click to set up)', {
        containerId: 'root-toaster',
        autoClose: false,
        closeOnClick: false,
        onClick: async () => {
          try {
            await ensureMessagingKey(user); // triggers WebAuthn / passkey or fallback
            toast.success('E2EE enabled', { containerId: 'root-toaster' });
          } catch (e) {
            toast.error(e?.message || 'E2EE setup failed. Check that WebAuthn/biometrics is available.', {
              containerId: 'root-toaster'
            });
          }
        },
      });
    });
  }, [user?.id]);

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
        style={{ zIndex: 2147483647 }} // MAX z-index so overlays can't cover it
      />

      <Suspense fallback={<div>Loading…</div>}>
        <Routes>
          {/* Public */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<Login />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/maps/view/:token" element={<PublicMindMapPage />} />

          {/* Protected (pathless parent, NO index route, children are ABSOLUTE paths) */}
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
