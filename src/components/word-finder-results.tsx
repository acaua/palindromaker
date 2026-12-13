import { useEffect, useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";

import { MIRROR_MATCH_MARKERS } from "@/components/mirror-match-markers";
import { eyebrowClass } from "@/components/ui";
import { useI18n } from "@/hooks/use-i18n";
import type { Dictionary, MirrorMatch } from "@/lib/dictionary";
import { mirrorMatch } from "@/lib/dictionary";
import { mirrorWord } from "@/lib/mirror-word";
import { resultCount } from "@/lib/i18n";

// A fixed row height the virtualizer can position without measuring, so it
// must match the row's rendered height. It is 44px at every breakpoint: a
// viewport-dependent height would need re-measuring, and 44 keeps the touch
// target comfortable on phones.
const ROW_HEIGHT = 44;
const OVERSCAN = 6;

// exported for its unit test: a virtualizer measures its scroll container,
// and a headless DOM has no layout, so no row is ever in view there
export const ResultRow = ({
  word,
  match,
  index,
  total,
  offset,
  onInsert,
}: {
  word: string;
  match: MirrorMatch;
  index: number;
  total: number;
  offset: number;
  onInsert: (word: string) => void;
}) => {
  const { t } = useI18n();
  const mirror = mirrorWord(word);
  const marker = match ? MIRROR_MATCH_MARKERS[match] : null;
  const markerLabel = marker ? t(marker.key) : null;

  return (
    <div
      role="listitem"
      aria-posinset={index + 1}
      aria-setsize={total}
      className="absolute top-0 left-0 h-11 w-full"
      style={{ transform: `translateY(${offset}px)` }}
    >
      <button
        type="button"
        onClick={() => onInsert(word)}
        // the word goes in where the caret was left, so the click must not
        // take the editor's focus away first
        onMouseDown={(event) => event.preventDefault()}
        className="flex h-11 w-full cursor-pointer items-center gap-3 px-4 text-left hover:bg-gray-50"
      >
        <span className="min-w-0 flex-1 truncate" title={word}>
          {word}
        </span>
        <span
          className={`min-w-0 truncate ${marker?.className ?? "text-gray-500"}`}
          title={markerLabel ?? mirror}
        >
          {mirror}
          {marker && <span className="sr-only"> ({markerLabel})</span>}
        </span>
        {marker && (
          <marker.Icon aria-hidden="true" className={`h-4 w-4 shrink-0 ${marker.className}`} />
        )}
      </button>
    </div>
  );
};

// The result list: broad searches match hundreds of thousands of words, so
// only the rows in view exist in the DOM. On phones the panel is in the page
// flow with no fixed height, so the list caps itself (`flex-none` instead of
// the collapsing `flex-1`) and scrolls internally.
export default function WordFinderResults({
  words,
  dictionary,
  onInsert,
}: {
  words: string[];
  dictionary: Dictionary;
  onInsert: (word: string) => void;
}) {
  const { lang, t } = useI18n();
  const scrollerRef = useRef<HTMLDivElement>(null);

  // TanStack Virtual's instance is not compiler-memoizable; safe here since
  // it stays local to this component
  // oxlint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: words.length,
    getScrollElement: () => scrollerRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: OVERSCAN,
    // avoid React 19's "flushSync was called from inside a lifecycle method" warning
    useFlushSync: false,
  });

  // a new search starts at the top, not wherever the last one was scrolled
  useEffect(() => {
    virtualizer.scrollToOffset(0);
  }, [words, virtualizer]);

  // grouped in the UI language's locale, not the browser's
  return (
    <>
      <div
        className={`flex items-center justify-between border-y border-gray-200 px-4 py-2 text-gray-500 ${eyebrowClass}`}
      >
        <span>{t("finder.word")}</span>
        <span role="status">
          {t("finder.mirror")} · {resultCount(lang, words.length)}
        </span>
      </div>
      <div
        ref={scrollerRef}
        role="list"
        aria-label={t("finder.resultsAria")}
        className="min-h-0 flex-1 overflow-y-auto font-mono text-base max-xl:flex-none max-xl:max-h-[55dvh]"
      >
        <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
          {virtualizer.getVirtualItems().map((row) => (
            <ResultRow
              key={words[row.index]}
              word={words[row.index]}
              match={mirrorMatch(dictionary, words[row.index])}
              index={row.index}
              total={words.length}
              offset={row.start}
              onInsert={onInsert}
            />
          ))}
        </div>
      </div>
    </>
  );
}
