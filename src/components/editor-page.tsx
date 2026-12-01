import { useCallback, useEffect, useRef, useState } from "react";

import Editor from "@/components/editor";
import type { FinderHandle } from "@/components/editor";
import { useAppEnvironment } from "@/components/app-environment-context";
import { useI18n } from "@/hooks/use-i18n";
import { clearShareFragment, openEditorSession } from "@/lib/editor-session";
import { schema } from "@/lib/editor-schema";

// the home route: today's page minus the header row, which the site header
// (brand, links, language select) now owns. The tagline stays here because
// it is page content, and the sr-only h1 keeps the document outline — the
// visible brand lives in the header's link.
export default function EditorPage() {
  const { storage, prefs, uiLanguage } = useAppEnvironment();
  // the editor's mount-time decisions are resolved once, reading the current
  // Preferences from the environment's store
  const [session] = useState(() =>
    openEditorSession({
      fragment: window.location.hash,
      storage,
      schema,
      prefs,
      uiLanguage,
    }),
  );
  // the share fragment is consumed once it has been read, so a reload after
  // "Edit this" falls back to storage; editing a shared palindrome replaces
  // the stored doc on the first edit (the conflict rules that then govern
  // saving live in persistence.ts)
  useEffect(() => {
    clearShareFragment();
  }, []);
  const { t } = useI18n();
  // open by default; the choice is remembered like the mirror-editing toggle
  const [finderOpen, setFinderOpen] = useState(session.finderOpen);
  // the status bar's "Find words" trigger; the panel's ✕ returns focus to it
  const triggerRef = useRef<HTMLButtonElement>(null);

  // shown and remembered together: the panel's state and its pref
  const setFinder = useCallback(
    (open: boolean) => {
      setFinderOpen(open);
      prefs.write({ finderOpen: open });
    },
    [prefs],
  );

  const toggleFinder = useCallback(() => setFinder(!finderOpen), [setFinder, finderOpen]);

  const closeFinder = useCallback(() => {
    setFinder(false);
    triggerRef.current?.focus();
  }, [setFinder]);

  // Esc closes the panel and hands focus back to the trigger, the same
  // close-and-refocus the site header's menu and the Share dropdown
  // follow (use-disclosure); a click outside is left alone — the panel is
  // a workspace beside the editor, not a transient menu
  useEffect(() => {
    if (!finderOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeFinder();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [finderOpen, closeFinder]);

  // one handle for the finder disclosure: the editor takes one prop instead
  // of four, and the layout below still reads `open` for its reservation
  const finder: FinderHandle = {
    open: finderOpen,
    toggle: toggleFinder,
    close: closeFinder,
    triggerRef,
  };

  return (
    // the word finder is a fixed panel from md up, so the column keeps out
    // of its way there; on phones the panel is in the flow below the card and
    // needs no reservation. `m-auto` centers the column like the mockup when
    // it fits, and falls back to page scroll from the top when a long
    // palindrome outgrows the viewport — the vertical padding is what that
    // fallback rests on, since the auto margins collapse to nothing exactly
    // then.
    <main
      className={`flex flex-1 flex-col bg-[#faf8f5] px-5 py-5 ${
        // the reservation is the mockup's column inset (27.5rem / 30rem)
        // plus one 1.25rem pad: at md it replaces pr-5, and the mockup
        // keeps that pad *inside* the column.
        finderOpen ? "md:pr-[28.75rem] xl:pr-[31.25rem]" : ""
      }`}
    >
      <div className="m-auto w-full max-w-3xl">
        {/* the navigation focus target (router.tsx); sr-only, so the
            visible brand stays in the header */}
        <h1 tabIndex={-1} className="sr-only outline-none">
          Palindromaker
        </h1>
        <p className="mt-2.5 max-w-xl text-sm leading-5 text-gray-600 md:mt-3 md:text-base md:leading-6">
          {t("app.tagline")}
        </p>
        <Editor session={session} finder={finder} />
      </div>
    </main>
  );
}
