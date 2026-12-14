import { useEffect } from "react";
import { useRouterState } from "@tanstack/react-router";

import { useAppEnvironment } from "@/components/app-environment-context";
import { useI18n } from "@/hooks/use-i18n";
import type { MessageKey } from "@/lib/i18n";
import { readDocParam } from "@/lib/source-doc";
import { onIndexChanged } from "@/lib/store-events";

const safeDecode = (value: string): string => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

const TITLE_KEYS: Record<string, MessageKey> = {
  "/": "meta.home",
  "/daily": "meta.daily",
  "/community": "meta.community",
  "/about": "meta.about",
  "/explore": "meta.explore",
  "/p": "meta.reader",
  "/saved": "meta.saved",
};

// One title for the whole app, driven by the route and the UI language. It
// lives in the root layout instead of each page so navigating between lazy
// routes cannot leave a page's mount/unmount effects fighting over the title.
// A document route (and the local reader's ?doc=) uses the document's own
// title/preview; the index event updates it as the document is renamed or
// saved, without re-rendering the shell on every save.
export const useRouteTitle = (): void => {
  const pathname = useRouterState({
    select: ({ location }) => location.pathname,
  });
  const search = useRouterState({
    select: ({ location }) => location.searchStr,
  });
  const { documents } = useAppEnvironment();
  const { t } = useI18n();

  const rawDocId = pathname.startsWith("/d/") ? pathname.slice(3) : null;
  const docId = rawDocId ? safeDecode(rawDocId) : pathname === "/p" ? readDocParam(search) : null;
  const key = pathname.startsWith("/d/")
    ? "meta.editor"
    : (TITLE_KEYS[pathname] ?? "error.notFound.title");

  useEffect(() => {
    const update = () => {
      const meta = docId ? documents.meta(docId) : null;
      const name = meta ? (meta.title ?? (meta.preview || t("editor.untitled"))) : t(key);
      document.title = `${name} · Palindromaker`;
    };
    update();
    return onIndexChanged(update);
  }, [docId, key, documents, t]);
};
