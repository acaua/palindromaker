import { useLayoutEffect, useState } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";

import { router } from "@/router";
import { AppEnvironmentProvider } from "@/components/app-environment-context";
import { useI18n } from "@/hooks/use-i18n";
import { openAppEnvironment } from "@/lib/app-environment";
import { applyDocumentLanguage, initUiLanguage } from "@/lib/i18n";
import { queryClient } from "@/queries/query-client";

// a thin shell: the one app environment (storage, Preferences, UI language),
// then the routed app. Everything that was page content lives in
// src/components/editor-page.tsx (home) and the other routes; the header
// lives in src/components/site-header.tsx.
export default function App() {
  // the one mount-time answer every component shares; opening it reads
  // storage and Preferences once instead of each consumer binding its own
  const [environment] = useState(() => openAppEnvironment());
  // once per page load: the stored UI language, else the browser's
  initUiLanguage(environment.uiLanguage);
  const { lang } = useI18n();
  // screen readers announce per the document language, not the UI's; a
  // layout effect updates it before the browser paints the first frame
  useLayoutEffect(() => {
    applyDocumentLanguage(lang);
  }, [lang]);

  return (
    <AppEnvironmentProvider environment={environment}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </AppEnvironmentProvider>
  );
}
