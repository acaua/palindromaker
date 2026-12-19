import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";
import type { EditorState, Transaction } from "@tiptap/pm/state";

import { isLetter } from "@/lib/check-palindrome";
import { analyzeDoc } from "@/lib/doc-analysis";
import type { DocAnalysis } from "@/lib/doc-analysis";
import { countLettersBefore, mirrorInsertDocPos, sourceCharLengthAt } from "@/lib/mirror-edit";
import { mirrorWord, mirrorsItself } from "@/lib/mirror-word";

// Putting a whole word into the document, the way mirror editing puts a
// single character into it: the word goes in at the caret and its mirror at
// the symmetric point in letter space, so a palindrome stays a palindrome.
//
// Nothing is ever deleted: the word is inserted at the caret even when text
// is selected, because removing a range would also have to remove whatever
// it is paired with on the other side.

// what inserting a word will do, which is also what the finder tells the
// user before the click: mirror both sides, insert at the caret only, or
// insert at the caret because mirroring is waiting for the text to read the
// same both ways again
export type WordInsertMode = "mirrored" | "caret" | "paused";

// the answer before an editor exists: mirroring off, so a click inserts at
// the caret only. Consumers that render before mount use this instead of
// deriving a mode from state.
export const DEFAULT_WORD_INSERT_MODE: WordInsertMode = "caret";

interface WordInsertion {
  // document positions in pre-edit coordinates, ordered so that applying
  // them in sequence leaves the remaining positions valid
  inserts: Array<{ pos: number; text: string }>;
  // where the caret ends up once every insert is applied: right after the
  // word on the caret's own side, which is where typing it would have left
  // it and where the next word goes
  caret: number;
}

// The character immediately beside pos inside its textblock, or undefined at
// a block boundary or document edge. Reading the source text by code point
// keeps an astral letter whole; using the resolved parent keeps a space from
// being added across paragraphs.
const adjacentChar = (
  doc: ProseMirrorNode,
  pos: number,
  side: "before" | "after",
): string | undefined => {
  if (pos < 0 || pos > doc.content.size) return undefined;
  const $pos = doc.resolve(pos);
  if (!$pos.parent.isTextblock) return undefined;
  const offset = pos - $pos.start();
  const text = $pos.parent.textContent;
  if (side === "before") {
    if (offset <= 0) return undefined;
    const slice = text.slice(Math.max(0, offset - 2), offset);
    return Array.from(slice).at(-1);
  }
  if (offset >= text.length) return undefined;
  return Array.from(text.slice(offset, offset + 2))[0];
};

const hasLetterBefore = (doc: ProseMirrorNode, pos: number): boolean => {
  const char = adjacentChar(doc, pos, "before");
  return char !== undefined && isLetter(char);
};

const hasLetterAfter = (doc: ProseMirrorNode, pos: number): boolean => {
  const char = adjacentChar(doc, pos, "after");
  return char !== undefined && isLetter(char);
};

// What inserting a word will do, which is also what the finder tells the
// user before the click. Mirroring is only meaningful while the text reads
// the same both ways, so a word follows the same rule as a keystroke. The
// enabled flag is a parameter because the toggle lives in the mirror
// extension: this module never reaches into its plugin.
export const wordInsertMode = (state: EditorState, enabled: boolean): WordInsertMode => {
  if (!enabled) {
    return "caret";
  }
  return analyzeDoc(state.doc).reading.isPalindrome ? "mirrored" : "paused";
};

const planWordInsert = (
  doc: ProseMirrorNode,
  analysis: DocAnalysis,
  caret: number,
  word: string,
  mode: WordInsertMode,
  charLengthAt: (docPos: number) => number,
): WordInsertion => {
  // the checker skips spaces, so padding can never break a palindrome; it
  // only keeps the inserted word from fusing with a letter next to it
  const at = (pos: number, text: string) => {
    const lead = hasLetterBefore(doc, pos) ? " " : "";
    const trail = hasLetterAfter(doc, pos) ? " " : "";
    return { pos, text: `${lead}${text}${trail}`, lead: lead.length };
  };

  const caretOnly = (text: string): WordInsertion => {
    const insert = at(caret, text);
    return {
      inserts: [{ pos: insert.pos, text: insert.text }],
      caret: caret + insert.lead + word.length,
    };
  };

  if (mode !== "mirrored") {
    return caretOnly(word);
  }

  const { letters } = analysis.reading;
  const before = countLettersBefore(letters, caret);

  // the caret is the center in letter space: a word that already reads the
  // same both ways is its own mirror and goes in once, any other word
  // brings its mirror in beside it. An empty document is this case, and
  // the word becomes the whole palindrome.
  if (2 * before === letters.length) {
    return caretOnly(mirrorsItself(word) ? word : `${word} ${mirrorWord(word)}`);
  }

  const mirrorPos = mirrorInsertDocPos(letters, before, charLengthAt);
  if (mirrorPos === undefined) {
    return caretOnly(word);
  }

  // the two points can only coincide at the center, handled above:
  // `before` counts every letter before the caret — expansion letters
  // included — so equal points mean the caret is the center in letter
  // space
  const own = at(caret, word);
  const other = at(mirrorPos, mirrorWord(word));
  return {
    // inserting at the later position first leaves the earlier one intact
    inserts: [own, other].sort((a, b) => b.pos - a.pos).map(({ pos, text }) => ({ pos, text })),
    caret:
      caret +
      own.lead +
      word.length +
      // an insert before the caret pushes it along
      (mirrorPos < caret ? other.text.length : 0),
  };
};

// The whole insertion as one transaction: both halves of the word and the
// caret between them, so it also undoes in one step.
export const wordInsertTransaction = (
  state: EditorState,
  word: string,
  mode: WordInsertMode,
): Transaction => {
  const caret = state.selection.from;
  const plan = planWordInsert(state.doc, analyzeDoc(state.doc), caret, word, mode, (pos) =>
    sourceCharLengthAt(state.doc, pos),
  );

  const tr = state.tr;
  for (const insert of plan.inserts) {
    tr.insertText(insert.text, insert.pos);
  }
  return tr.setSelection(TextSelection.create(tr.doc, plan.caret));
};
