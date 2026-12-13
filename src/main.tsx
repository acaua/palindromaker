import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import App from "@/App";
import { initErrorReporting } from "@/lib/error-reporting";
import { initGoatcounter } from "@/lib/goatcounter";
import "@/styles/globals.css";

// GoatCounter only when configured (see .env.local.example); the router
// counts one pageview per route. Sentry is off without a DSN and in local dev
// unless VITE_SENTRY_ENABLE=1 is set.
initGoatcounter();
initErrorReporting();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
