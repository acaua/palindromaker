/* oxlint-disable jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions */
// The reader's accessible path is the stepper; a tap on the text is a passive
// accelerant and the surface must stay non-focusable so native selection and
// scrolling are never intercepted (ADR-0005). Adding keyboard handlers or a
// tab stop to the text would be worse than the warning these two rules raise.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent, ReactNode } from "react";
import { Link } from "@tanstack/react-router";

import CopyButton from "@/components/copy-button";
import PalindromeStatus from "@/components/palindrome-status";
import ReaderArc from "@/components/reader-arc";
import ReaderStepper from "@/components/reader-stepper";
import { buttonClass, cardClass, readingSurfaceClass } from "@/components/ui";
import { useI18n } from "@/hooks/use-i18n";
import { useSwipeStep } from "@/hooks/use-swipe-step";
import { activeOrdinal, analyzeReaderText } from "@/lib/reader-analysis";
import type { ActiveStep, ReaderGrapheme } from "@/lib/reader-analysis";
import { letterClasses } from "@/lib/letter-palette";
import type { MirrorSide } from "@/lib/letter-palette";
import { textHash } from "@/lib/share-link";

// A line cut where the gap starts and ends, so its hatching is one unbroken
// pattern instead of restarting at every letter.
const gapRuns = (graphemes: ReaderGrapheme[]): ReaderGrapheme[][] => {
  const runs: ReaderGrapheme[][] = [];
  for (const grapheme of graphemes) {
    const run = runs.at(-1);
    if (run && run[0].role.gap === grapheme.role.gap) run.push(grapheme);
    else runs.push([grapheme]);
  }
  return runs;
};

// up to here a text is set in the larger size
const SHORT_TEXT = 40;

// The reader: the text fills the page as static semantic text, with the same
// letter marks as the editor. Read-only-ness is structural: nothing is
// editable, so no input event needs claiming and no mutation can slip through.
// It opens on the first pair, joined by the Mirror arc, so the idea is visible
// before any tap; tapping a letter or stepping with the buttons below (the
// accessible path) moves both. Native selection, copy and vertical scroll are
// never intercepted.
export default function Reader({
  text,
  extraFooter,
  sourceDocId,
  author,
  title,
}: {
  text: string;
  // the post view adds Copy link / View on Bluesky under the same actions
  extraFooter?: ReactNode;
  // when the reader was opened from the library, Edit this returns to that
  // document instead of creating a duplicate from the fragment
  sourceDocId?: string;
  // the Bluesky author, credited in the title of a copy opened in the editor
  author?: string;
  // the local document reader uses its own heading; a shared link keeps the
  // default "A shared palindrome"
  title?: string;
}) {
  const { t } = useI18n();
  const analysis = useMemo(() => analyzeReaderText(text), [text]);
  const hasSteps = analysis.pairCount > 0;
  // the chosen step is held with the text it was chosen on, so a new shared
  // link drops it during render instead of through a reset effect
  const [chosen, setChosen] = useState<{ text: string; value: ActiveStep } | null>(null);
  const opening = hasSteps ? { step: 0, pivot: analysis.steps[0].graphemes[0] } : null;
  const active: ActiveStep | null = chosen?.text === text ? chosen.value : opening;
  const rootRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const previousTextRef = useRef(text);

  // A same-route #t= replacement is a new shared link: return to the top and
  // announce the heading. The first mount is deliberately left alone, so a
  // plain page load never steals focus or scroll.
  useEffect(() => {
    if (previousTextRef.current === text) return;
    previousTextRef.current = text;
    window.scrollTo(0, 0);
    rootRef.current?.querySelector("h1")?.focus();
  }, [text]);

  const pivotTo = useCallback(
    (step: number, pivot = analysis.steps[step].graphemes[0]) => {
      setChosen({ text, value: { step, pivot } });
    },
    [text, analysis],
  );

  // one step inward or outward, clamped so the boundaries never loop
  const activeStep = active?.step;
  const stepTo = useCallback(
    (direction: 1 | -1) => {
      if (activeStep === undefined) return;
      pivotTo(Math.min(analysis.steps.length - 1, Math.max(0, activeStep + direction)));
    },
    [activeStep, analysis, pivotTo],
  );

  // The swipe is the accelerant, and unlike the buttons it must yield to a
  // native selection: a drag or long-press that selects text is not a gesture
  // for stepping. The stepper buttons stay unguarded — they are the accessible
  // path and cannot be conflated with a text selection.
  const stepFromGesture = useCallback(
    (direction: 1 | -1) => {
      if (!window.getSelection()?.isCollapsed) return;
      stepTo(direction);
    },
    [stepTo],
  );

  useSwipeStep(surfaceRef, stepFromGesture);

  const onSurfaceClick = (event: MouseEvent<HTMLDivElement>) => {
    // a drag-select leaves a non-collapsed selection on mouseup and can still
    // fire click: don't steal it for a tap
    if (!window.getSelection()?.isCollapsed) return;
    const element = (event.target as HTMLElement).closest<HTMLElement>("[data-step]");
    if (!element) return;
    const step = Number(element.dataset.step);
    const grapheme = Number(element.dataset.grapheme);
    if (!Number.isNaN(step) && !Number.isNaN(grapheme)) pivotTo(step, grapheme);
  };

  const highlightClasses = (grapheme: ReaderGrapheme): string => {
    const mirror: MirrorSide | undefined =
      active && grapheme.step === active.step
        ? // a lone center is its own mirror, so it reads as both halves at
          // once (the editor paints its center letter the same way)
          analysis.steps[active.step].loneCenter
          ? "both"
          : grapheme.index === active.pivot
            ? "pivot"
            : "mirror"
        : undefined;
    const classes = [letterClasses({ ...grapheme.role, gap: undefined, mirror })];
    if (grapheme.step !== undefined) classes.push("cursor-pointer");
    return classes.filter(Boolean).join(" ");
  };

  const renderGrapheme = (grapheme: ReaderGrapheme) => (
    <span
      key={grapheme.index}
      data-grapheme={grapheme.index}
      data-step={grapheme.step}
      className={highlightClasses(grapheme)}
    >
      {grapheme.value}
    </span>
  );

  return (
    <div ref={rootRef} className="flex w-full flex-1 flex-col">
      <h1 tabIndex={-1} className="sr-only outline-none">
        {title ?? t("reader.title")}
      </h1>
      <div className={`grid min-h-[14.375rem] flex-1 md:min-h-[18.75rem] ${cardClass}`}>
        <div className="relative mx-auto grid w-full max-w-[56.25rem] min-w-0">
          {active && (
            <ReaderArc
              textRef={surfaceRef}
              analysis={analysis}
              ordinal={activeOrdinal(analysis, active)}
            />
          )}
          {/* positioned, so the text is painted over the arc */}
          <div
            ref={surfaceRef}
            role="region"
            aria-label={title ?? t("reader.ariaLabel")}
            onClick={onSurfaceClick}
            className={`relative flex min-w-0 flex-col justify-center break-words whitespace-pre-wrap ${readingSurfaceClass(text.length <= SHORT_TEXT)}`}
          >
            {analysis.lines.map((line) => (
              <p key={line.id}>
                {gapRuns(line.graphemes).map((run) =>
                  run[0].role.gap ? (
                    <span key={run[0].index} className={letterClasses({ gap: "broken" })}>
                      {run.map(renderGrapheme)}
                    </span>
                  ) : (
                    run.map(renderGrapheme)
                  ),
                )}
              </p>
            ))}
          </div>
        </div>
      </div>
      <footer className="pt-2">
        <div className="flex min-h-11 flex-wrap items-center gap-x-1 pl-1.5">
          <PalindromeStatus
            hasLetters={analysis.hasLetters}
            isPalindrome={analysis.isPalindrome}
            clash={analysis.clash}
          />
          {/* keyed by the text: a new link opens on its own first pair, and a
              fresh live region does not announce it */}
          {hasSteps && active && (
            <ReaderStepper key={text} steps={analysis.steps} active={active} onStep={stepTo} />
          )}
        </div>
        {hasSteps && <p className="pl-1.5 text-sm leading-5 text-muted">{t("reader.tapHint")}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-y-2">
          <CopyButton
            variant="link"
            label={t("reader.copyText")}
            title={t("reader.copyText")}
            copiedLabel={t("share.copied")}
            failedLabel={t("share.copyFailed")}
            className="-ml-1.5"
            getText={() => text}
          />
          {/* A library read knows the source document and returns to it
              directly, as its main action: it is already the reader's own. A
              shared link has no source, so the launcher creates a new document
              from the fragment. */}
          {sourceDocId ? (
            <Link
              to="/d/$id"
              params={{ id: sourceDocId }}
              className={`ml-auto ${buttonClass({ size: "lg" })}`}
            >
              {t("reader.edit")}
            </Link>
          ) : (
            <>
              <Link
                to="/"
                hash={textHash(text)}
                search={author === undefined ? {} : { by: author }}
                className={buttonClass({ variant: "link", size: "sm" })}
              >
                {t(author === undefined ? "reader.edit" : "reader.openInEditor")}
              </Link>
              <Link to="/" className={`ml-auto ${buttonClass({ size: "lg" })}`}>
                {t("reader.makeOwn")}
              </Link>
            </>
          )}
        </div>
        {extraFooter && (
          <div className="mt-2 -ml-1.5 flex flex-wrap items-center gap-y-2">{extraFooter}</div>
        )}
      </footer>
    </div>
  );
}
