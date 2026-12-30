/* oxlint-disable jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions */
// The reader's accessible path is the stepper; a tap on the text is a passive
// accelerant and the surface must stay non-focusable so native selection and
// scrolling are never intercepted (ADR-0005). Adding keyboard handlers or a
// tab stop to the text would be worse than the warning these two rules raise.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent, ReactNode } from "react";
import { ClipboardDocumentIcon } from "@heroicons/react/24/solid";
import { Link } from "@tanstack/react-router";

import CopyButton from "@/components/copy-button";
import PageHeading from "@/components/page-heading";
import PalindromeStatus from "@/components/palindrome-status";
import ReaderStepper from "@/components/reader-stepper";
import { buttonClass, cardClass, palindromeSurfaceClass } from "@/components/ui";
import { useI18n } from "@/hooks/use-i18n";
import { useSwipeStep } from "@/hooks/use-swipe-step";
import { analyzeReaderText } from "@/lib/reader-analysis";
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

// The reader: the same card, typography and letter marks as the editor, rendered as static semantic text instead of a locked
// ProseMirror view. Read-only-ness is now structural — nothing is editable,
// so no input event needs claiming and no mutation can slip through — and
// the mirror exploration is pointer-friendly: tap a letter to light its
// mirror pair, or step with the buttons below (the accessible path). Native
// selection, copy and vertical scroll are never intercepted.
export default function Reader({
  text,
  extraFooter,
  hint,
  sourceDocId,
  author,
  title,
}: {
  text: string;
  // the post view adds Copy link / View on Bluesky to the same footer
  extraFooter?: ReactNode;
  // the post view swaps the shared-link line for its own
  hint?: string;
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
  // the active step is held with the text it was chosen on, so a new shared
  // link drops it during render instead of through a reset effect
  const [activeState, setActiveState] = useState<{ text: string; value: ActiveStep } | null>(null);
  const active = activeState?.text === text ? activeState.value : null;
  const hasSteps = analysis.pairCount > 0;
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
    (step: number, chosen?: number) => {
      setActiveState({
        text,
        value: {
          step,
          pivot: chosen ?? analysis.steps[step]?.graphemes[0] ?? 0,
        },
      });
    },
    [text, analysis],
  );

  // Move one step: from no active step, Prev enters at the center and Next at
  // the outermost pair; otherwise clamp so the boundaries never loop.
  const stepTo = useCallback(
    (direction: 1 | -1) => {
      const last = analysis.steps.length - 1;
      if (last < 0) return;
      if (!active) {
        pivotTo(direction === 1 ? 0 : last);
        return;
      }
      pivotTo(Math.min(last, Math.max(0, active.step + direction)));
    },
    [active, analysis, pivotTo],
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
    <div ref={rootRef} className="mx-auto w-full max-w-3xl">
      <PageHeading>{title ?? t("reader.title")}</PageHeading>
      <p className="mt-2.5 max-w-xl text-sm leading-5 text-muted md:mt-3 md:text-base md:leading-6">
        {hint ?? t("reader.hint")}
      </p>
      <p className="mt-1 max-w-xl text-sm leading-5 text-muted">
        {t("reader.normalizationHint")}
        {hasSteps && ` ${t("reader.tapHint")}`}
      </p>
      <div className={`mt-5 overflow-hidden md:mt-8 ${cardClass}`}>
        <div
          ref={surfaceRef}
          role="region"
          aria-label={title ?? t("reader.ariaLabel")}
          onClick={onSurfaceClick}
          className={`min-h-32 break-words whitespace-pre-wrap md:min-h-40 pb-8 md:pb-10 ${palindromeSurfaceClass}`}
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
        <footer className="flex flex-wrap items-center justify-start gap-x-4 gap-y-2 border-t border-line bg-wash px-4 py-2.5 md:justify-between md:px-5">
          <PalindromeStatus
            hasLetters={analysis.hasLetters}
            isPalindrome={analysis.isPalindrome}
            clash={analysis.clash}
          />
          {/* A library read knows the source document and returns to it
              directly; a shared link has no source and the launcher creates
              a new document from the fragment. */}
          <div className="flex flex-wrap items-center gap-2">
            <CopyButton
              label={t("reader.copyText")}
              title={t("reader.copyText")}
              copiedLabel={t("share.copied")}
              failedLabel={t("share.copyFailed")}
              className="max-md:min-h-11"
              icon={<ClipboardDocumentIcon aria-hidden="true" className="h-4 w-4 text-muted" />}
              getText={() => text}
            />
            {sourceDocId ? (
              <Link
                to="/d/$id"
                params={{ id: sourceDocId }}
                className={buttonClass({ variant: "link", size: "sm" })}
              >
                {t("reader.edit")}
              </Link>
            ) : (
              <Link
                to="/"
                hash={textHash(text)}
                search={author === undefined ? {} : { by: author }}
                className={buttonClass({ variant: "link", size: "sm" })}
              >
                {t(author === undefined ? "reader.edit" : "reader.openInEditor")}
              </Link>
            )}
            {extraFooter}
          </div>
        </footer>
      </div>
      {hasSteps && <ReaderStepper steps={analysis.steps} active={active} onStep={stepTo} />}
      {!sourceDocId && (
        <p className="mt-6">
          <Link to="/" className={buttonClass({ size: "lg" })}>
            {t("reader.back")}
          </Link>
        </p>
      )}
    </div>
  );
}
