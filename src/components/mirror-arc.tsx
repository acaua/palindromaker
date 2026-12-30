import { Fragment, useEffect, useId, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { Editor } from "@tiptap/react";
import type { Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

import { analyzeDoc } from "@/lib/doc-analysis";
import type { DocAnalysis } from "@/lib/doc-analysis";
import { mirroredStretch, unitEnd } from "@/lib/letter-space";
import { linesOf, mirrorArc } from "@/lib/mirror-arc";
import type { ArcShape, Box, Point } from "@/lib/mirror-arc";
import { caretOrdinal, characterEnd } from "@/lib/palindrome-extension";

// how long the writer has to pause before it appears
const PAUSE_MS = 600;

// Where a run of letters is on screen. Measured word by word: a space at the
// end of a line hangs past the text's edge.
const measure = (
  view: EditorView,
  { reading, text }: DocAnalysis,
  [from, to]: [number, number],
  origin: DOMRect,
): Box[] => {
  const range = document.createRange();
  const pieces: Box[] = [];
  let start: number | undefined;
  let end: number | undefined;
  const flush = () => {
    if (start === undefined || end === undefined) return;
    const a = view.domAtPos(start, 1);
    const b = view.domAtPos(characterEnd(view.state.doc, end), -1);
    range.setStart(a.node, a.offset);
    range.setEnd(b.node, b.offset);
    for (const rect of range.getClientRects()) {
      pieces.push({
        left: rect.left - origin.left,
        right: rect.right - origin.left,
        top: rect.top - origin.top,
        bottom: rect.bottom - origin.top,
      });
    }
    start = undefined;
    end = undefined;
  };
  let previous: number | undefined;
  for (let ordinal = from; ordinal <= to; ordinal++) {
    const letter = reading.letters[ordinal];
    if (!letter) continue;
    if (previous !== undefined && unitEnd(text, previous) !== letter.text) flush();
    previous = letter.text;
    // one character can expand into letters without a position of their own
    if (letter.at === undefined) continue;
    start ??= letter.at;
    end = letter.at;
  }
  flush();
  return linesOf(pieces);
};

// where the text turns: the middle of a lone center, or between a pair
const centerPoint = (
  view: EditorView,
  analysis: DocAnalysis,
  origin: DOMRect,
): Point | undefined => {
  const count = analysis.reading.letters.length;
  const middle = Math.ceil(count / 2) - 1;
  const box = measure(view, analysis, [middle, middle], origin)[0];
  if (!box) return undefined;
  return {
    x: count % 2 === 1 ? (box.left + box.right) / 2 : box.right,
    y: (box.top + box.bottom) / 2,
  };
};

// A paragraph the curve passes behind. Its outline is painted over the curve,
// in the sheet's color, so the curve stops short of every letter.
interface Outline {
  text: string;
  style: CSSProperties;
}

interface Drawing extends ArcShape {
  outlines: Outline[];
}

const outlinesOf = (view: EditorView, { from, to }: ArcShape["turn"], origin: DOMRect) => {
  const outlines: Outline[] = [];
  for (const paragraph of view.dom.children) {
    const rect = paragraph.getBoundingClientRect();
    const top = rect.top - origin.top;
    if (!paragraph.textContent || top > to.y || rect.bottom - origin.top < from.y) continue;
    // whatever decides where its lines break
    const { fontSize, lineHeight, whiteSpace, overflowWrap } = getComputedStyle(paragraph);
    outlines.push({
      text: paragraph.textContent,
      style: {
        left: rect.left - origin.left,
        top,
        width: rect.width,
        fontSize,
        lineHeight,
        whiteSpace,
        overflowWrap: overflowWrap as CSSProperties["overflowWrap"],
      },
    });
  }
  return outlines;
};

const draw = (view: EditorView, layer: Element, floor: Element | null): Drawing | null => {
  const { state } = view;
  if (!state.selection.empty) return null;
  const analysis = analyzeDoc(state.doc);
  const ordinal = caretOrdinal(state, analysis);
  const stretch =
    ordinal === undefined ? null : mirroredStretch(analysis.reading, analysis.text, ordinal);
  if (!stretch) return null;

  const origin = layer.getBoundingClientRect();
  const arc = mirrorArc({
    first: measure(view, analysis, stretch.first, origin),
    second: measure(view, analysis, stretch.second, origin),
    center: centerPoint(view, analysis, origin),
    lineHeight: Number.parseFloat(getComputedStyle(view.dom).lineHeight),
    width: origin.width,
    textEnd: (view.dom.lastElementChild?.getBoundingClientRect().bottom ?? 0) - origin.top,
    floor: (floor?.getBoundingClientRect().top ?? origin.bottom) - origin.top,
  });
  return arc && { ...arc, outlines: arc.crosses ? outlinesOf(view, arc.turn, origin) : [] };
};

// The curve joining the word at the caret to the letters that mirror it. Each
// end is in the other half's color, so it stands out from the text around it.
// It lies behind the text and only decorates: it takes no taps, and the tinted
// letters already say which letter answers which.
export default function MirrorArc({
  editor,
  floorId,
}: {
  editor: Editor;
  // an element at the bottom of the sheet the curve must stay above, if shown
  floorId: string;
}) {
  const layerRef = useRef<HTMLDivElement>(null);
  const [arc, setArc] = useState<Drawing | null>(null);
  const inksId = useId();

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let frame: number | undefined;
    // typing hides it; until the pause is over, only a caret move brings it
    // back: a new line can resize the sheet mid-word
    let waiting = false;

    const show = () => {
      waiting = false;
      if (!editor.isInitialized || editor.isDestroyed || !layerRef.current) return;
      setArc(draw(editor.view, layerRef.current, document.getElementById(floorId)));
    };
    const showSoon = () => {
      if (waiting) return;
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(show);
    };
    const onTransaction = ({ transaction }: { transaction: Transaction }) => {
      if (transaction.docChanged) {
        waiting = true;
        if (frame !== undefined) cancelAnimationFrame(frame);
        clearTimeout(timer);
        setArc(null);
        timer = setTimeout(show, PAUSE_MS);
      } else if (transaction.selectionSet && !editor.view.composing) {
        clearTimeout(timer);
        waiting = false;
        showSoon();
      }
    };

    editor.on("transaction", onTransaction);
    editor.on("create", showSoon);
    // the text wraps again when its width or its font changes
    const observer = new ResizeObserver(showSoon);
    if (layerRef.current) observer.observe(layerRef.current);
    document.fonts?.addEventListener("loadingdone", showSoon);
    return () => {
      editor.off("transaction", onTransaction);
      editor.off("create", showSoon);
      observer.disconnect();
      document.fonts?.removeEventListener("loadingdone", showSoon);
      clearTimeout(timer);
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, [editor, floorId]);

  return (
    <div
      ref={layerRef}
      aria-hidden="true"
      data-mirror-arc=""
      className="mirror-arc pointer-events-none absolute inset-0"
    >
      {arc && (
        <Fragment key={arc.curve}>
          <svg>
            <linearGradient
              id={inksId}
              gradientUnits="userSpaceOnUse"
              x1={arc.turn.from.x}
              y1={arc.turn.from.y}
              x2={arc.turn.to.x}
              y2={arc.turn.to.y}
            >
              <stop className="arc-ink-second" offset={arc.turn.at - 0.04} />
              <stop className="arc-ink-first" offset={arc.turn.at + 0.04} />
            </linearGradient>
            <path data-curve="" d={arc.curve} stroke={`url("#${inksId}")`} />
          </svg>
          {arc.outlines.map(({ text, style }) => (
            <div
              key={style.top}
              className="arc-outline palindrome-text"
              data-text={text}
              style={style}
            />
          ))}
          <svg>
            <path className="arc-ink-second" d={arc.first} />
            <path className="arc-ink-first" d={arc.second} />
          </svg>
        </Fragment>
      )}
    </div>
  );
}
