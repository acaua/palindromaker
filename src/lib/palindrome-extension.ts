import { Extension } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

import { analyzeDoc } from "@/lib/doc-analysis";
import type { DocAnalysis } from "@/lib/doc-analysis";
import {
  CENTER_CLASSES,
  GAP_BACKGROUND,
  MIRROR_BACKGROUND,
  PIVOT_BACKGROUND,
} from "@/lib/letter-palette";

interface PalindromePluginState {
  analysis: DocAnalysis;
  baseDecorations: DecorationSet;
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

// center and gap decorations depend only on the document, not the selection
const computeBaseDecorations = (doc: ProseMirrorNode, analysis: DocAnalysis): DecorationSet => {
  const { reading } = analysis;
  const decorations: Decoration[] = [];

  if (reading.center) {
    const [centerStart, centerEnd] = reading.center;
    const startPos = reading.letters[centerStart]?.at;
    const endPos = reading.letters[centerEnd]?.at;

    // a lone center is its own mirror, so it reads as both halves at once
    if (startPos !== undefined && startPos === endPos) {
      decorations.push(Decoration.inline(startPos, startPos + 1, { class: CENTER_CLASSES.both }));
    } else {
      if (startPos !== undefined) {
        decorations.push(Decoration.inline(startPos, startPos + 1, { class: CENTER_CLASSES.left }));
      }
      if (endPos !== undefined) {
        decorations.push(Decoration.inline(endPos, endPos + 1, { class: CENTER_CLASSES.right }));
      }
    }
  }

  // the gap exists on its own: text whose outermost letters already differ
  // ("hello world") breaks without ever producing a center
  if (reading.gapText) {
    const [gapStart, gapEnd] = reading.gapText;
    const startAt = reading.gap === undefined ? undefined : reading.letters[reading.gap[0]]?.at;
    const endAt = reading.gap === undefined ? undefined : reading.letters[reading.gap[1]]?.at;
    const from = startAt ?? firstMappedPos(analysis.positions, gapStart, gapEnd);
    const to = endAt ?? lastMappedPos(analysis.positions, gapStart, gapEnd);

    if (from !== undefined && to !== undefined) {
      decorations.push(Decoration.inline(from, to + 1, { class: GAP_BACKGROUND }));
    }
  }

  return DecorationSet.create(doc, decorations);
};

const computeCaretDecorations = (state: EditorState, analysis: DocAnalysis): Decoration[] => {
  const anchorText = analysis.posToIndex.get(state.selection.from);
  if (anchorText === undefined) return [];

  const anchorOrdinal = analysis.reading.ordinalAt[anchorText];
  if (anchorOrdinal === undefined) return [];

  const mirrorOrdinal = analysis.reading.letters[anchorOrdinal]?.mirror;
  const mirrorPos =
    mirrorOrdinal === undefined ? undefined : analysis.reading.letters[mirrorOrdinal]?.at;
  if (mirrorPos === undefined) return [];

  return [
    Decoration.inline(mirrorPos, mirrorPos + 1, { class: MIRROR_BACKGROUND }),
    Decoration.inline(state.selection.from, state.selection.from + 1, {
      class: PIVOT_BACKGROUND,
    }),
  ];
};

const buildState = (
  state: EditorState,
  analysis: DocAnalysis,
  baseDecorations: DecorationSet,
): PalindromePluginState => {
  const caretDecorations = computeCaretDecorations(state, analysis);
  return {
    analysis,
    baseDecorations,
    decorations: caretDecorations.length
      ? baseDecorations.add(state.doc, caretDecorations)
      : baseDecorations,
  };
};

export const createPalindromePlugin = () =>
  new Plugin<PalindromePluginState>({
    key: palindromePluginKey,
    state: {
      init: (_, state) => {
        const analysis = analyzeDoc(state.doc);
        return buildState(state, analysis, computeBaseDecorations(state.doc, analysis));
      },
      apply: (tr, prev, _oldState, newState) => {
        // meta-only transactions change nothing the decorations depend on
        if (!tr.docChanged && !tr.selectionSet) {
          return prev;
        }
        // the analysis only depends on the document: reuse it for
        // selection-only transactions (caret moves)
        const analysis = tr.docChanged ? analyzeDoc(newState.doc) : prev.analysis;
        const baseDecorations = tr.docChanged
          ? computeBaseDecorations(newState.doc, analysis)
          : prev.baseDecorations;
        return buildState(newState, analysis, baseDecorations);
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
