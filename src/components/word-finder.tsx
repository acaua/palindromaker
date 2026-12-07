import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { XMarkIcon } from "@heroicons/react/24/solid";

import { FinderLegend } from "@/components/legend";
import { iconButtonClass } from "@/components/ui";
import WordFinderControls from "@/components/word-finder-controls";
import WordFinderResults from "@/components/word-finder-results";
import { useAppEnvironment } from "@/components/app-environment-context";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useDictionary } from "@/hooks/use-dictionary";
import { useI18n } from "@/hooks/use-i18n";
import { useInView } from "@/hooks/use-in-view";
import type { Language, SearchMode } from "@/lib/dictionary";
import { searchWords } from "@/lib/dictionary";
import type { MessageKey } from "@/lib/i18n";
import { prefersReducedData } from "@/lib/network-info";
import { dictionaryLanguageForUi } from "@/lib/language-pair";
import type { WordInsertMode } from "@/lib/word-insert";
import { dictionaryKey } from "@/queries/query-keys";

const SEARCH_DELAY = 150;

// keep in step with the Tailwind `xl` breakpoint and the panel's dock classes
const DOCKED_QUERY = "(min-width: 80rem)";

// what a click on a result will do, said before the click rather than
// discovered after it
const insertHintKeys: Record<WordInsertMode, MessageKey> = {
  mirrored: "finder.hintMirrored",
  paused: "finder.hintPaused",
  caret: "finder.hintCaret",
};

// the one muted note style the panel uses for its loading, idle and
// no-match lines
const FinderNote = ({ children }: { children: ReactNode }) => (
  <p className="px-4 pb-4 text-sm text-gray-500">{children}</p>
);

// The finder panel. Below xl it is an ordinary block in the page flow,
// rendered below the editor card, so it never covers the editor and the user
// scrolls down to reach it. From xl up the editor and the 25rem panel fit
// side by side, so it becomes a floating panel docked beside the editor: the
// top offset clears the sticky site header (h-14 + gap), which would
// otherwise swallow the panel's top edge. Docking any earlier squeezed the
// editor to ~350px on tablets. Whether it is shown at all is the app's
// finderOpen state — closed here means rendered as nothing.
export default function WordFinder({
  open,
  onClose,
  onInsertWord,
  insertMode,
}: {
  open: boolean;
  onClose: () => void;
  onInsertWord: (word: string) => void;
  insertMode: WordInsertMode;
}) {
  const { prefs } = useAppEnvironment();
  const { t, lang: uiLang } = useI18n();
  const queryClient = useQueryClient();
  const [language, setLanguage] = useState<Language>(() => {
    const stored = prefs.read();
    return stored.langChosen ? stored.lang : dictionaryLanguageForUi(uiLang);
  });
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<SearchMode>("starts");
  // The panel sits below the editor until xl, so a first load should not pay
  // for a dictionary the user has not reached. Save-Data skips the preload
  // entirely and waits for an interaction.
  const [interacted, setInteracted] = useState(false);
  const [reducedData] = useState(prefersReducedData);
  const panelRef = useRef<HTMLElement>(null);
  // Opening the panel below the dock breakpoint used to change only
  // aria-expanded: the panel was just off-screen, so a tap looked like it did
  // nothing. Scroll it under the sticky header, but only for a user-opened
  // panel (a persisted open panel must not move the page on load).
  const wasOpenRef = useRef(open);
  useEffect(() => {
    const opening = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!opening) return;
    // On a mouse/trackpad the search is the obvious next place for the caret.
    // preventScroll keeps the explicit scroll below in charge, and a coarse
    // pointer skips this so the phone does not pop its keyboard.
    if (window.matchMedia("(pointer: fine)").matches) {
      panelRef.current
        ?.querySelector<HTMLInputElement>('input[type="text"]')
        ?.focus({ preventScroll: true });
    }
    if (window.matchMedia(DOCKED_QUERY).matches) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    panelRef.current?.scrollIntoView?.({
      block: "start",
      behavior: reduced ? "auto" : "smooth",
    });
  }, [open]);
  const inView = useInView(panelRef, { enabled: open });
  const enabled = open && (interacted || (inView && !reducedData));
  const state = useDictionary(language, enabled);
  const dictionary = state.status === "ready" ? state.dictionary : null;
  // searching every keystroke would scan hundreds of thousands of words
  const search = useDebouncedValue(query, SEARCH_DELAY);

  // A switch drops the previous language instead of letting 600k-word
  // dictionaries stack up in the Query cache for the session.
  const changeLanguage = (code: Language) => {
    if (code !== language) {
      queryClient.removeQueries({ queryKey: dictionaryKey(language) });
    }
    setLanguage(code);
    setInteracted(true);
    prefs.write({ lang: code, langChosen: true });
  };

  const changeQuery = (next: string) => {
    setInteracted(true);
    setQuery(next);
  };

  const changeMode = (next: SearchMode) => {
    setInteracted(true);
    setMode(next);
  };

  // derived, not stored: a dictionary that is still loading or failed to
  // load has no results, so another language's words can never linger
  const results = useMemo(
    () => (dictionary ? searchWords(dictionary, search, mode) : []),
    [dictionary, search, mode],
  );

  const hasQuery = search.trim() !== "";
  // The dock only fills the viewport once it has rows to show. Before that it
  // is a compact card — an empty 788px column was the panel's least polished
  // state.
  const dockedWithResults = dictionary !== null && hasQuery && results.length > 0;

  if (!open) return null;

  // On phones the panel is in the page flow, so nothing reserves its space;
  // the results list caps its own height and scrolls internally instead.
  return (
    <aside
      ref={panelRef}
      id="word-finder-panel"
      aria-label={t("finder.aria")}
      className={`z-20 mt-5 flex scroll-mt-16 flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-gray-200/60 xl:fixed xl:top-16 xl:right-20 xl:mt-0 xl:w-[25rem] ${
        dockedWithResults ? "xl:bottom-12" : "xl:bottom-auto xl:max-h-[calc(100dvh-5rem)]"
      }`}
    >
      <div className="flex shrink-0 items-center justify-between border-b border-gray-100 px-5 py-3.5">
        <span className="font-semibold text-gray-900">{t("findWords")}</span>
        <button
          type="button"
          aria-label={t("finder.close")}
          onClick={onClose}
          className={iconButtonClass}
        >
          <XMarkIcon aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col pt-3">
        <WordFinderControls
          query={query}
          onQueryChange={changeQuery}
          onQueryFocus={() => setInteracted(true)}
          language={language}
          onLanguageChange={changeLanguage}
          mode={mode}
          onModeChange={changeMode}
        />

        <p
          className={`px-4 pb-3 text-xs ${
            insertMode === "paused" ? "text-amber-700" : "text-gray-500"
          }`}
        >
          {t(insertHintKeys[insertMode])}
        </p>

        {state.status === "loading" && <FinderNote>{t("finder.loading")}</FinderNote>}

        {state.status === "failed" && (
          <p className="px-4 pb-4 text-sm text-red-700">
            {t("finder.error")}{" "}
            <button
              type="button"
              onClick={state.retry}
              className="cursor-pointer underline max-md:inline-flex max-md:min-h-11 max-md:items-center"
            >
              {t("finder.retry")}
            </button>
          </p>
        )}

        {dictionary && !hasQuery && <FinderNote>{t("finder.idle")}</FinderNote>}

        {dictionary && hasQuery && results.length === 0 && (
          <FinderNote>{t("finder.noMatches")}</FinderNote>
        )}

        {dictionary && results.length > 0 && (
          <WordFinderResults words={results} dictionary={dictionary} onInsert={onInsertWord} />
        )}

        <div className="mt-auto">
          <FinderLegend />
        </div>
      </div>
    </aside>
  );
}
