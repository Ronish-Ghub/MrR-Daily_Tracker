import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// vite-plugin-pwa auto-injects the service worker registration in production
// builds, so nothing else is needed here for basic install + offline support.
