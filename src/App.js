// src/App.js
import React, { lazy, Suspense, useEffect } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

import { UI } from './ui/constants';
import GlobalAgentCompletionToasts from './components/GlobalAgentCompletionToasts';

import LandingPage from './pages/landing';
import Dashboard from './components/Dashboard';

import { initKeyStorage } from './crypto/e2eeKeys.js';

import PrivacyPage from './pages/privacy/privacy';
import TermsPage from './pages/terms/terms';

const OpenAiQuery         = lazy(() => import('./pages/openai-query'));
const AgentResponsesPage  = lazy(() => import('./pages/agent-responses'));
const AacRunDetailPage    = lazy(() => import('./pages/aac-run-detail'));
const MindMapPage         = lazy(() => import('./pages/mindmap'));
const AcceptedConnections = lazy(() => import('./pages/accepted-connections'));
const PaymentsPage        = lazy(() => import('./components/payments/PaymentsPage'));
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
    initKeyStorage().catch(() => { /* best-effort */ });
  }, []);

  return (
    <div>
      <ToastContainer {...UI.toastContainer} />
      <GlobalAgentCompletionToasts />

      <Suspense fallback={<div>Loading…</div>}>
        <Routes>
          {/* Public */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<Login />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/maps/view/:token" element={<PublicMindMapPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/terms" element={<TermsPage />} />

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
              <Route path="success" element={<PaymentSuccess />} />
              <Route path="cancelled" element={<PaymentCancelled />} />
            </Route>
            <Route path="/openai" element={<OpenAiQuery />} />
            <Route path="/agent-responses" element={<AgentResponsesPage />} />
            <Route path="/agent-responses/:runId" element={<AgentResponsesPage />} />
            <Route path="/aac-runs/:runId" element={<AacRunDetailPage />} />
          </Route>

          {/* Catch-all */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </div>
  );
}
