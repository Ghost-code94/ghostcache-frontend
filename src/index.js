// src/index.jsx  (or index.js)  – only the relevant part shown
import React, { useContext } from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter as Router } from "react-router-dom";

import App from "./App";
import { initializeObservability } from "./observability/tracing";
import { AuthProvider, AuthContext } from "./context/AuthContext";
import { WebSocketProvider } from "./context/WebSocketContext";
import { ThemeProvider } from "./context/ThemeContext";
import "./index.css";

initializeObservability();

const root = ReactDOM.createRoot(document.getElementById("root"));

/* ────────────────────────────────────────────────────────────── */
/* Helper: re-mount WebSocketProvider when user?.id changes      */
function WSProviderWithKey({ children }) {
  const { user } = useContext(AuthContext);     // grab current user
  return (
    <WebSocketProvider key={user?.id || "anon"}>
      {children}
    </WebSocketProvider>
  );
}
/* ────────────────────────────────────────────────────────────── */

root.render(
  <React.StrictMode>
    <Router>
      <AuthProvider>
        <WSProviderWithKey>
          <ThemeProvider>
            <App />
          </ThemeProvider>
        </WSProviderWithKey>
      </AuthProvider>
    </Router>
  </React.StrictMode>
);
