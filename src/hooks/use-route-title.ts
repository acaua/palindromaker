import { useEffect } from "react";
import { useRouterState } from "@tanstack/react-router";

import { useI18n } from "@/hooks/use-i18n";
import type { MessageKey } from "@/lib/i18n";

const TITLE_KEYS: Record<string, MessageKey> = {
  "/": "meta.home",
  "/about": "meta.about",
  "/explore": "meta.explore",
  "/p": "meta.reader",
  "/saved": "meta.saved",
};

// One title for the whole app, driven by the route and the UI language. It
// lives in the root layout instead of each page so navigating between lazy
// routes cannot leave a page's mount/unmount effects fighting over the title.
export const useRouteTitle = (): void => {
  const pathname = useRouterState({
    select: ({ location }) => location.pathname,
  });
  const { t } = useI18n();
  const key = pathname.startsWith("/d/")
    ? "meta.editor"
    : (TITLE_KEYS[pathname] ?? "error.notFound.title");

  useEffect(() => {
    document.title = `${t(key)} · Palindromaker`;
  }, [key, t]);
};
