import { Extension } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

import { analyzeDoc } from "@/lib/doc-analysis";
import type { DocAnalysis } from "@/lib/doc-analysis";
import { letterClasses } from "@/lib/letter-palette";
import type { LetterRole, MirrorSide } from "@/lib/letter-palette";
import { centerHalves, inkOf } from "@/lib/letter-space";

interface DocumentMarks {
  analysis: DocAnalysis;
  base: DecorationSet;
  withCenter: DecorationSet;
}

interface PalindromePluginState extends DocumentMarks {
  decorations: DecorationSet;
}

export const palindromePluginKey = new PluginKey<PalindromePluginState>("palindrome");

// first and last document position mapped by the text range [from, to];
// normalization can leave the ends of a gap without a position of their own
// (a source character that decomposes into several letters), so the ends are
// scanned inwards before giving up
const firstMappedPos = (
  positions: Array<number | undefined>,
  from: number,
  to: number,
): number | undefined => {
  for (let index = from; index <= to; index++) {
    const pos = positions[index];
    if (pos !== undefined) return pos;
  }
  return undefined;
};

const lastMappedPos = (
  positions: Array<number | undefined>,
  from: number,
  to: number,
): number | undefined => {
  for (let index = to; index >= from; index--) {
    const pos = positions[index];
    if (pos !== undefined) return pos;
  }
  return undefined;
};

// The end of the source character at `pos`: an astral letter is two UTF-16
// units, and splitting its surrogate pair would render replacement glyphs. A
// combining mark typed after its letter is part of it too.
export const characterEnd = (doc: ProseMirrorNode, pos: number): number => {
  const text = doc.textBetween(pos, Math.min(pos + 8, doc.content.size), "\n", "\n");
  return pos + (/^.\p{M}*/su.exec(text)?.[0].length ?? 1);
};

const mark = (doc: ProseMirrorNode, pos: number, role: LetterRole): Decoration =>
  Decoration.inline(pos, characterEnd(doc, pos), { class: letterClasses(role) });

// The inks and the gap depend only on the document, not the selection. Each is
// one range however long the text is; ProseMirror splits it only where another
// mark starts.
const computeBaseDecorations = (doc: ProseMirrorNode, analysis: DocAnalysis): DecorationSet => {
  const { reading, positions } = analysis;
  const decorations: Decoration[] = [];
  const end = doc.content.size;

  if (reading.inks) {
    const { firstEnd, secondStart } = reading.inks;
    const firstTo = firstMappedPos(positions, firstEnd, positions.length - 1) ?? end;
    const secondFrom = firstMappedPos(positions, secondStart, positions.length - 1);
    decorations.push(Decoration.inline(0, firstTo, { class: letterClasses({ ink: "first" }) }));
    if (secondFrom !== undefined) {
      decorations.push(
        Decoration.inline(secondFrom, end, { class: letterClasses({ ink: "second" }) }),
      );
    }
  }

  // text whose outermost letters already differ ("hello world") is all gap
  if (reading.gapText) {
    const [gapStart, gapEnd] = reading.gapText;
    const startAt = reading.gap === undefined ? undefined : reading.letters[reading.gap[0]]?.at;
    const endAt = reading.gap === undefined ? undefined : reading.letters[reading.gap[1]]?.at;
    const from = startAt ?? firstMappedPos(positions, gapStart, gapEnd);
    const to = endAt ?? lastMappedPos(positions, gapStart, gapEnd);

    if (from !== undefined && to !== undefined) {
      decorations.push(
        Decoration.inline(from, characterEnd(doc, to), { class: letterClasses({ gap: "open" }) }),
      );
    }
  }

  return DecorationSet.create(doc, decorations);
};

// The center's solid blocks, only on a finished palindrome: on an unfinished
// text they would make the innermost pair so far look final.
const computeCenterDecorations = (doc: ProseMirrorNode, analysis: DocAnalysis): Decoration[] => {
  const { reading } = analysis;
  const halves = centerHalves(reading.center);
  if (!reading.isPalindrome || !reading.center || !halves) return [];

  const [start, end] = reading.center;
  const startPos = reading.letters[start]?.at;
  const endPos = reading.letters[end]?.at;
  const decorations: Decoration[] = [];
  if (startPos !== undefined) decorations.push(mark(doc, startPos, { center: halves.start }));
  if (start !== end && endPos !== undefined) {
    decorations.push(mark(doc, endPos, { center: halves.end }));
  }
  return decorations;
};

// The letter at the caret: the one just before it, or the one just after when
// nothing is before it. A writer at the end of the text sees the letter they
// typed last.
export const caretOrdinal = (state: EditorState, analysis: DocAnalysis): number | undefined => {
  const { head, $head } = state.selection;
  const ordinalOf = (pos: number): number | undefined => {
    const index = analysis.posToIndex.get(pos);
    return index === undefined ? undefined : analysis.reading.ordinalAt[index];
  };
  if (!$head.parent.isTextblock) return undefined;

  const offset = $head.parentOffset;
  const text = $head.parent.textBetween(Math.max(0, offset - 8), offset, "\n", "\n");
  const before = /.\p{M}*$/su.exec(text)?.[0].length;
  return (before === undefined ? undefined : ordinalOf(head - before)) ?? ordinalOf(head);
};

interface CaretMarks {
  decorations: Decoration[];
  // the caret is touching the center, which must step aside: a caret cannot be
  // seen between two solid blocks
  atCenter: boolean;
}

const computeCaretMarks = (state: EditorState, analysis: DocAnalysis): CaretMarks => {
  const { letters, center } = analysis.reading;
  const pivot = caretOrdinal(state, analysis);
  const mirror = pivot === undefined ? undefined : letters[pivot]?.mirror;
  if (pivot === undefined || mirror === undefined) return { decorations: [], atCenter: false };

  const sides: Array<[number, MirrorSide]> =
    pivot === mirror
      ? [[pivot, "both"]]
      : [
          [pivot, "pivot"],
          [mirror, "mirror"],
        ];
  const decorations: Decoration[] = [];
  for (const [ordinal, side] of sides) {
    const pos = letters[ordinal]?.at;
    if (pos === undefined) return { decorations: [], atCenter: false };
    decorations.push(mark(state.doc, pos, { ink: inkOf(letters, ordinal), mirror: side }));
  }
  return { decorations, atCenter: center?.includes(pivot) ?? false };
};

// everything that depends on the document alone
const analyzeState = (doc: ProseMirrorNode): DocumentMarks => {
  const analysis = analyzeDoc(doc);
  const base = computeBaseDecorations(doc, analysis);
  return {
    analysis,
    base,
    withCenter: base.add(doc, computeCenterDecorations(doc, analysis)),
  };
};

const buildState = (state: EditorState, marks: DocumentMarks): PalindromePluginState => {
  const caret = computeCaretMarks(state, marks.analysis);
  return {
    ...marks,
    decorations: (caret.atCenter ? marks.base : marks.withCenter).add(state.doc, caret.decorations),
  };
};

export const createPalindromePlugin = () =>
  new Plugin<PalindromePluginState>({
    key: palindromePluginKey,
    state: {
      init: (_, state) => buildState(state, analyzeState(state.doc)),
      apply: (tr, prev, _oldState, newState) => {
        // meta-only transactions change nothing the decorations depend on
        if (!tr.docChanged && !tr.selectionSet) {
          return prev;
        }
        // caret moves reuse what only the document decides
        return buildState(newState, tr.docChanged ? analyzeState(newState.doc) : prev);
      },
    },
    props: {
      decorations: (state) => palindromePluginKey.getState(state)?.decorations,
    },
  });

export const Palindrome = Extension.create({
  name: "palindrome",

  addProseMirrorPlugins() {
    return [createPalindromePlugin()];
  },
});
