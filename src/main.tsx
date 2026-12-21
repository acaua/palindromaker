import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import App from "@/App";
import { initErrorReporting } from "@/lib/error-reporting";
import { initGoatcounter } from "@/lib/goatcounter";
import "@/styles/globals.css";

// GoatCounter only when configured (see .env.local.example); the router
// counts one pageview per route. Sentry is off without a DSN and in local dev
// unless VITE_SENTRY_ENABLE=1 is set.
// The root and document routes both end up in the editor; request its route
// chunk as soon as the shell boots, in parallel with the router startup and
// the / → /d/:id hand-off, instead of waiting for the second navigation.
if (window.location.pathname === "/" || window.location.pathname.startsWith("/d/")) {
  // best-effort warm-up: the router's lazy import owns the real load and
  // error path, so a failed prefetch must not surface as an unhandled rejection
  void import("@/components/document-page").catch(() => undefined);
}

initGoatcounter();
initErrorReporting();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
