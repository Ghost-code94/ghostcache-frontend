// src/App.js
import React, { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import LandingPage from './pages/landing';
// import Login from './pages/login';
import Dashboard from './components/Dashboard';
// import PrivateRoute from './components/PrivateRoute';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
// import ProtectedLayout from './components/ProtectedLayout';

const OpenAiQuery       = lazy(() => import('./pages/openai-query'));
const MindMapPage       = lazy(() => import('./pages/mindmap'));
const AcceptedConnections = lazy(() => import('./pages/accepted-connections'));
const PaymentsPage      = lazy(() => import('./components/payments/PaymentsPage'));
const CheckoutButton    = lazy(() => import('./components/payments/CheckoutButton'));
const PaymentSuccess    = lazy(() => import('./components/payments/PaymentSuccess'));
const PaymentCancelled  = lazy(() => import('./components/payments/PaymentCancelled'));
const Inbox             = lazy(() => import('./pages/inbox'));
const UploadStory       = lazy(() => import('./pages/UploadStory'));
const ResetPasswordPage = lazy(() => import('./pages/reset-password'));
const ConnectionRequests= lazy(() => import('./pages/ConnectionRequests'));
const StoryViewer       = lazy(() => import('./pages/StoryViewer'));
const SearchResultsPage = lazy(() => import('./pages/search-results'));
const ProfilePage       = lazy(() => import('./pages/profile'));
const UserProfilePage   = lazy(() => import('./pages/user-profile'));
const SharedFeedPage    = lazy(() => import('./pages/shared-feed'));
const UserFeedPage      = lazy(() => import('./pages/user-feed'));
const PrivateRoute        = lazy(() => import('./components/PrivateRoute'));
const ProtectedLayout     = lazy(() => import('./components/ProtectedLayout'));
const Login               = lazy(() => import('./pages/login'));

export default function App() {
  const enableToasts = process.env.REACT_APP_ENABLE_TOASTS === 'true';

  return (
    <div>
      {enableToasts && <ToastContainer />}
      <Suspense fallback={<div>Loading…</div>}>
        <Routes>
          {/* Public */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<Login />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />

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




// import React, { lazy, Suspense } from 'react';
// import { Routes, Route, Navigate, useNavigate } from 'react-router-dom';
// import { ToastContainer } from 'react-toastify';
// import 'react-toastify/dist/ReactToastify.css';

// // 🔻 Lazily loaded pages/components
// const LandingPage         = lazy(() => import('./components/LandingPage'));
// const Login               = lazy(() => import('./components/Login'));
// const ResetPassword       = lazy(() => import('./components/ResetPassword'));

// const PrivateRoute        = lazy(() => import('./components/PrivateRoute'));
// const ProtectedLayout     = lazy(() => import('./components/ProtectedLayout'));

// const Dashboard           = lazy(() => import('./components/Dashboard'));
// const SearchResults       = lazy(() => import('./components/SearchResults'));
// const UserProfile         = lazy(() => import('./components/UserProfile'));
// const Inbox               = lazy(() => import('./components/Inbox'));
// const Profile             = lazy(() => import('./components/Profile'));
// const UserFeed            = lazy(() => import('./components/UserFeed'));
// const SharedFeed          = lazy(() => import('./components/SharedFeed'));

// const ConnectionRequests  = lazy(() => import('./pages/ConnectionRequests'));
// const UploadStory         = lazy(() => import('./pages/UploadStory'));
// const StoryViewer         = lazy(() => import('./pages/StoryViewer'));

// // already lazy in your code
// const OpenAiQuery         = lazy(() => import('./components/OpenAiQuery'));
// const MindMapPage         = lazy(() => import('./components/MindMapPage'));
// const AcceptedConnections = lazy(() => import('./components/AcceptedConnections'));
// const PaymentsPage        = lazy(() => import('./components/payments/PaymentsPage'));
// const CheckoutButton      = lazy(() => import('./components/payments/CheckoutButton'));
// const PaymentSuccess      = lazy(() => import('./components/payments/PaymentSuccess'));
// const PaymentCancelled    = lazy(() => import('./components/payments/PaymentCancelled'));

// function App() {
//   const navigate = useNavigate();

//   const handleEditProfile      = () => navigate('/user-profile');
//   const handleInbox            = () => navigate('/inbox');
//   const handleConnections      = () => navigate('/accepted-connections');
//   const handleConnectionRequest= () => navigate('/connection-requests');
//   const handleSearchUsers = (query) =>
//     navigate(`/search-results?query=${encodeURIComponent(query)}`);  

//   const enableToasts = process.env.REACT_APP_ENABLE_TOASTS === 'true';