import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import { ReplaceStep } from "@tiptap/pm/transform";

import { isLetter, normalizeText } from "@/lib/check-palindrome";
import { analyzeDoc } from "@/lib/doc-analysis";
import {
  countLettersBefore,
  letterAtDocPos,
  mirrorDeleteDocPoses,
  mirrorInsertDocPos,
} from "@/lib/mirror-edit";
import { wordInsertTransaction, wordInsertMode } from "@/lib/word-insert";

export interface MirrorEditingOptions {
  // state the toggle starts in, e.g. restored from a previous session
  enabled: boolean;
  // called with the new state every time the toggle command runs, so
  // remembering the choice lives next to restoring it
  onChange?: (enabled: boolean) => void;
}

interface MirrorEditingPluginState {
  enabled: boolean;
}

type MirrorMeta = { enabled: boolean } | { own: true };

export const mirrorPluginKey = new PluginKey<MirrorEditingPluginState>("mirrorEditing");

// decides where a single-character edit has to be duplicated so the text
// stays a palindrome; returns null when the edit must be left untouched
const mirrorEdits = (
  transactions: readonly Transaction[],
  oldState: EditorState,
  newState: EditorState,
): Transaction | null => {
  if (!mirrorPluginKey.getState(newState)?.enabled) {
    return null;
  }

  // never react to our own mirror edits or to IME compositions
  if (
    transactions.some((tr) => {
      const meta = tr.getMeta(mirrorPluginKey) as MirrorMeta | undefined;
      return (meta !== undefined && "own" in meta) || !!tr.getMeta("composition");
    })
  ) {
    return null;
  }

  // only simple, single-step user edits are mirrored; anything else (paste,
  // paragraph joins, undo/redo of combined events, multi-char replacements)
  // is left untouched
  const docChanges = transactions.filter((tr) => tr.docChanged);
  if (docChanges.length !== 1 || docChanges[0].steps.length !== 1) {
    return null;
  }
  const step = docChanges[0].steps[0];
  if (!(step instanceof ReplaceStep)) {
    return null;
  }

  // mirroring is only meaningful while the pre-edit text is a palindrome;
  // letter positions are read from the pre-edit document
  const { reading } = analyzeDoc(oldState.doc);
  if (!reading.isPalindrome) {
    return null;
  }

  // plain typing: a single text character inserted into an empty range
  if (
    step.from === step.to &&
    step.slice.openStart === 0 &&
    step.slice.openEnd === 0 &&
    step.slice.content.childCount === 1
  ) {
    const typed = step.slice.content.firstChild;
    if (!typed?.isText || !typed.text || typed.text.length !== 1) {
      return null;
    }
    const expansion = normalizeText(typed.text);
    if (!isLetter(expansion)) {
      // letters pair up; anything the checker skips needs no mirror edit
      return null;
    }

    const pL = countLettersBefore(reading.letters, step.from);
    const mirrorPos = mirrorInsertDocPos(reading.letters, pL);
    if (mirrorPos === undefined) {
      return null;
    }

    // a character that normalizes into several letters (a Hangul
    // syllable) mirrors as the expansion the other way around; a plain
    // character is duplicated as typed, accents and case included. The
    // expansion of a single source character is single UTF-16 units (a
    // lone surrogate never normalizes into a pair), so unit-wise
    // reversal is exact here
    // oxlint-disable-next-line typescript/no-misused-spread
    const units = [...expansion];
    const mirrored = units.length > 1 ? units.reverse().join("") : typed.text;

    // the typed character is already part of newState: positions at or after
    // the insertion point shifted by one
    const adjusted = mirrorPos >= step.from ? mirrorPos + 1 : mirrorPos;
    return newState.tr.insertText(mirrored, adjusted).setMeta(mirrorPluginKey, { own: true });
  }

  // plain deletion: a single character removed from an empty slice
  if (step.to - step.from === 1 && step.slice.content.size === 0) {
    const deleted = oldState.doc.textBetween(step.from, step.to, "\n", "\n");
    if (deleted.length !== 1 || !isLetter(normalizeText(deleted))) {
      return null;
    }

    const dL = letterAtDocPos(reading.letters, step.from);
    if (dL === undefined) {
      return null;
    }
    const mirrorPoses = mirrorDeleteDocPoses(reading.letters, dL);
    if (mirrorPoses.length === 0) {
      // the deleted letters are the center: what remains still reads the
      // same both ways
      return null;
    }

    // the deleted character is already gone in newState: positions after
    // the deletion point shifted back by one
    const adjusted = mirrorPoses.map((pos) => (pos > step.from ? pos - 1 : pos));
    // deleting the later position first leaves the earlier ones valid
    const tr = newState.tr;
    for (const pos of adjusted.sort((a, b) => b - a)) {
      tr.delete(pos, pos + 1);
    }
    return tr.setMeta(mirrorPluginKey, { own: true });
  }

  return null;
};

// the mirror editing toggle, read where the plugin key lives so callers do
// not reach into the plugin themselves
export const mirrorEnabled = (state: EditorState): boolean =>
  mirrorPluginKey.getState(state)?.enabled ?? false;

// The transaction the insertWord command dispatches: both halves of the
// word and the caret between them, marked as this plugin's own edit. The
// mark matters — a one-letter word is a single-character insert, which
// appendTransaction would otherwise mirror a second time.
export const wordInsertTransactionFor = (state: EditorState, word: string): Transaction =>
  wordInsertTransaction(state, word, wordInsertMode(state, mirrorEnabled(state))).setMeta(
    mirrorPluginKey,
    { own: true },
  );

export const createMirrorPlugin = ({ enabled = false } = {}) =>
  new Plugin<MirrorEditingPluginState>({
    key: mirrorPluginKey,
    state: {
      init: () => ({ enabled }),
      apply: (tr, prev) => {
        const meta = tr.getMeta(mirrorPluginKey) as MirrorMeta | undefined;
        if (!meta || "own" in meta) {
          return prev;
        }
        return { enabled: meta.enabled };
      },
    },
    appendTransaction: (transactions, oldState, newState) =>
      mirrorEdits(transactions, oldState, newState),
  });

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    mirrorEditing: {
      toggleMirrorEditing: () => ReturnType;
      insertWord: (word: string) => ReturnType;
    };
  }
}

export const MirrorEditing = Extension.create<MirrorEditingOptions>({
  name: "mirrorEditing",

  addOptions() {
    return { enabled: false };
  },

  addCommands() {
    return {
      toggleMirrorEditing:
        () =>
        ({ state, dispatch }) => {
          const enabled = !(mirrorPluginKey.getState(state)?.enabled ?? false);
          if (dispatch) {
            dispatch(state.tr.setMeta(mirrorPluginKey, { enabled }));
            this.options.onChange?.(enabled);
          }
          return true;
        },

      insertWord:
        (word: string) =>
        ({ state, dispatch }) => {
          if (dispatch) {
            dispatch(wordInsertTransactionFor(state, word));
          }
          return true;
        },
    };
  },

  addProseMirrorPlugins() {
    return [createMirrorPlugin({ enabled: this.options.enabled })];
  },
});
