import { describe, expect, test } from "vite-plus/test";
import { history, undo } from "@tiptap/pm/history";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { Slice } from "@tiptap/pm/model";
import { ReplaceStep } from "@tiptap/pm/transform";

import { buildDoc } from "@/test/schema";
import { analyzeDoc } from "@/lib/doc-analysis";
import { createMirrorPlugin, mirrorPluginKey, wordInsertTransactionFor } from "./mirror-extension";

const docText = (state: EditorState) =>
  state.doc.textBetween(0, state.doc.content.size, "\n", "\n");

const createState = (text: string, options?: { enabled: boolean }) =>
  EditorState.create({
    doc: buildDoc(text),
    plugins: [history(), createMirrorPlugin(options)],
  });

const enableMirror = (state: EditorState) =>
  state.apply(state.tr.setMeta(mirrorPluginKey, { enabled: true }));

const typeChar = (state: EditorState, pos: number, char: string) =>
  state.apply(state.tr.insertText(char, pos, pos));

const backspaceAt = (state: EditorState, pos: number) => state.apply(state.tr.delete(pos - 1, pos));

const deleteForwardAt = (state: EditorState, pos: number) =>
  state.apply(state.tr.delete(pos, pos + 1));

// deleting a range wider than one UTF-16 unit, as an astral letter needs
const deleteRange = (state: EditorState, from: number, to: number) =>
  state.apply(state.tr.delete(from, to));

// a word finder click: the caret sits where the user left it, and the
// command dispatches one transaction from there
const insertWord = (state: EditorState, pos: number, word: string) => {
  const placed = state.apply(state.tr.setSelection(TextSelection.create(state.doc, pos)));
  return placed.apply(wordInsertTransactionFor(placed, word));
};

describe("mirror editing disabled", () => {
  test("typing is not duplicated", () => {
    const state = typeChar(createState("aba"), 4, "c");

    expect(docText(state)).toBe("abac");
  });
});

describe("initial state", () => {
  test("the plugin can start enabled", () => {
    // how a toggle remembered from a previous session comes back, without
    // a toggle transaction after the editor mounts
    const state = typeChar(createState("aba", { enabled: true }), 4, "c");

    expect(docText(state)).toBe("cabac");
  });
});

describe("mirror editing", () => {
  const enabled = (text: string) => enableMirror(createState(text));

  test("typing at the end duplicates the char at the start", () => {
    const state = typeChar(enabled("aba"), 4, "c");

    expect(docText(state)).toBe("cabac");
  });

  test("typing at the start duplicates the char at the end", () => {
    const state = typeChar(enabled("aba"), 1, "c");

    expect(docText(state)).toBe("cabac");
  });

  test("typing in the middle duplicates around the center", () => {
    const state = typeChar(enabled("aba"), 3, "c");

    expect(docText(state)).toBe("acbca");
  });

  test("the first char in an empty document becomes the center", () => {
    const state = typeChar(enableMirror(createState("")), 1, "a");

    expect(docText(state)).toBe("a");
  });

  test("typing after a single char wraps around it", () => {
    const state = typeChar(enabled("a"), 2, "b");

    expect(docText(state)).toBe("bab");
  });

  test("a first non-letter char is left alone", () => {
    const state = typeChar(enableMirror(createState("")), 1, "!");

    expect(docText(state)).toBe("!");
  });

  test("non-letters are not mirrored", () => {
    const state = typeChar(enabled("aba"), 4, ",");

    expect(docText(state)).toBe("aba,");
  });

  test("case and accents are kept as typed", () => {
    const state = typeChar(enabled("AbBa"), 5, "Ç");

    expect(docText(state)).toBe("ÇAbBaÇ");
  });

  test("typing is not mirrored when the text is not a palindrome", () => {
    const state = typeChar(enabled("ab"), 3, "c");

    expect(docText(state)).toBe("abc");
  });

  test("works across paragraphs", () => {
    const state = typeChar(enabled("ab\nba"), 7, "c");

    expect(docText(state)).toBe("cab\nbac");
  });
});

describe("mirror deletion", () => {
  const enabled = (text: string) => enableMirror(createState(text));

  test("backspace removes the mirrored pair", () => {
    const state = backspaceAt(enabled("aba"), 4);

    expect(docText(state)).toBe("b");
  });

  test("backspace of the center letter only removes the center", () => {
    const state = backspaceAt(enabled("aba"), 3);

    expect(docText(state)).toBe("aa");
  });

  test("forward delete removes the mirrored pair", () => {
    const state = deleteForwardAt(enabled("aba"), 1);

    expect(docText(state)).toBe("b");
  });

  test("deleting a non-letter is not mirrored", () => {
    const state = backspaceAt(enabled("a,a"), 3);

    expect(docText(state)).toBe("aa");
  });

  test("deleting is not mirrored when the text is not a palindrome", () => {
    const state = backspaceAt(enabled("abc"), 4);

    expect(docText(state)).toBe("ab");
  });

  test("joining paragraphs is not mirrored", () => {
    // a paragraph join is a ReplaceStep spanning the block boundary
    const state = enabled("ab\nba");
    const joined = state.apply(state.tr.step(new ReplaceStep(3, 5, Slice.empty, true)));

    expect(docText(joined)).toBe("abba");
  });
});

describe("inserting a word", () => {
  const enabled = (text: string) => enableMirror(createState(text));

  test("the word is inserted with its mirror opposite", () => {
    const state = insertWord(enabled("aba"), 4, "cd");

    expect(docText(state)).toBe("dc aba cd");
  });

  test("the word is inserted alone while the toggle is off", () => {
    const state = insertWord(createState("aba"), 4, "cd");

    expect(docText(state)).toBe("aba cd");
  });

  test("the word is inserted alone when the text is not a palindrome", () => {
    const state = insertWord(enabled("abc"), 4, "cd");

    expect(docText(state)).toBe("abc cd");
  });

  test("a one-letter word is not mirrored twice", () => {
    // the insertion is a single-character step, which mirror editing would
    // duplicate if the transaction were not marked as the plugin's own
    const state = insertWord(enabled("a,,a"), 3, "a");

    expect(docText(state)).toBe("a,a,a");
  });

  test("a word is mirrored around a composed expansion", () => {
    // the caret after "가" has passed both its letters: the word goes in
    // after the syllable, its mirror before the center b
    const state = insertWord(enabled("가bᅡᄀ"), 3, "cd");

    expect(docText(state)).toBe("가 dc b cd ᅡᄀ");
  });

  test("a word is inserted at the caret alone when the mirror point falls inside an expansion", () => {
    // the caret after the precomposed ᅡ mirrors into the middle of the
    // leading "가": no whole-character insert lands there, so the word
    // goes in unmirrored and what remains is not a palindrome
    const state = insertWord(enabled("가bᅡᄀ"), 4, "cd");

    expect(docText(state)).toBe("가bᅡ cd ᄀ");
    expect(analyzeDoc(state.doc).reading.isPalindrome).toBe(false);
  });

  test("a word mirrored from the start lands after an astral final letter", () => {
    // both edges pad away from the neighbouring astral letters, and the
    // mirror insertion must land after the whole final 𐐀
    const state = insertWord(enabled("𐐀a𐐀"), 1, "cd");

    expect(docText(state)).toBe("cd 𐐀a𐐀 dc");
    expect(analyzeDoc(state.doc).reading.isPalindrome).toBe(true);
  });
});

describe("mirror editing around normalization expansions", () => {
  // "가" reads as two letters (ᄀ ᅡ) sharing one document position, so it
  // exercises every position-math path the plain cases never do
  const enabled = (text: string) => enableMirror(createState(text));

  test("typing a Hangul syllable inserts its reversed expansion opposite", () => {
    // the mirror of a two-letter character is the expansion the other way
    // around, so the text still reads the same both ways
    const state = typeChar(enabled("aba"), 4, "가");

    expect(docText(state)).toBe("ᅡᄀaba가");
  });

  test("typing next to a Hangul syllable mirrors around the expansion", () => {
    // the caret after "가" has passed both its letters, so the mirror
    // point sits between the center and the precomposed ᅡ
    const state = typeChar(enabled("가bᅡᄀ"), 3, "c");

    expect(docText(state)).toBe("가cbcᅡᄀ");
  });

  test("typing where the mirror point falls inside an expansion is left untouched", () => {
    // the caret after the precomposed ᅡ mirrors into the middle of the
    // leading "가": no whole-character insert lands there, so the edit
    // passes through unmirrored and what remains no longer reads the
    // same both ways — the gap highlight has something to paint
    const state = typeChar(enabled("가bᅡᄀ"), 4, "c");

    expect(docText(state)).toBe("가bᅡcᄀ");
    expect(analyzeDoc(state.doc).reading.isPalindrome).toBe(false);
  });

  test("backspacing a composed syllable removes the whole mirror pair", () => {
    const state = backspaceAt(enabled("가bᅡᄀ"), 2);

    expect(docText(state)).toBe("b");
  });

  test("deleting a precomposed jamo cascades to its expansion mirror", () => {
    // the trailing ᄀ pairs with the ᄀ inside the leading "가"; removing
    // that character takes the ᅡ with it, whose mirror is the other ᅡ
    const state = deleteForwardAt(enabled("가bᅡᄀ"), 4);

    expect(docText(state)).toBe("b");
  });

  test("backspacing the precomposed ᅡ removes the composed mirror side", () => {
    const state = backspaceAt(enabled("가bᅡᄀ"), 4);

    expect(docText(state)).toBe("b");
  });

  test("backspacing the center of a Hangul palindrome removes only the center", () => {
    const state = backspaceAt(enabled("가bᅡᄀ"), 3);

    expect(docText(state)).toBe("가ᅡᄀ");
  });
});

describe("mirror editing around astral letters", () => {
  const enabled = (text: string) => enableMirror(createState(text));

  test("typing an astral letter at the end mirrors it at the start", () => {
    const state = typeChar(enabled("aba"), 4, "𐐀");

    expect(docText(state)).toBe("𐐀aba𐐀");
  });

  test("typing a letter after an astral letter wraps it", () => {
    // "𐐀" occupies doc positions 1-2, so the caret after it is at 3
    const state = typeChar(enabled("𐐀"), 3, "a");

    expect(docText(state)).toBe("a𐐀a");
  });

  test("typing at the start of an astral palindrome inserts after the final astral letter", () => {
    // mirroring the start must land after the whole final 𐐀, not inside it
    const state = typeChar(enabled("𐐀a𐐀"), 1, "b");

    expect(docText(state)).toBe("b𐐀a𐐀b");
  });

  test("backspacing a final astral letter removes its astral mirror", () => {
    // delete doc positions 4-6, the final 𐐀
    const state = deleteRange(enabled("𐐀a𐐀"), 4, 6);

    expect(docText(state)).toBe("a");
  });

  test("forward-deleting a leading astral letter removes its astral mirror", () => {
    // delete doc positions 1-3, the leading 𐐀
    const state = deleteRange(enabled("𐐀a𐐀"), 1, 3);

    expect(docText(state)).toBe("a");
  });

  test("deleting the center between astral mirrors removes only the center", () => {
    const state = deleteRange(enabled("𐐀a𐐀"), 3, 4);

    expect(docText(state)).toBe("𐐀𐐀");
  });
});

describe("history", () => {
  test("a mirrored keystroke undoes in a single step", () => {
    let state = typeChar(enableMirror(createState("aba")), 4, "c");
    expect(docText(state)).toBe("cabac");

    let undone: EditorState | undefined;
    undo(state, (tr) => {
      undone = state.apply(tr);
    });
    state = undone as EditorState;

    expect(docText(state)).toBe("aba");
  });

  test("an inserted word undoes in a single step", () => {
    let state = insertWord(enableMirror(createState("aba")), 4, "cd");
    expect(docText(state)).toBe("dc aba cd");

    let undone: EditorState | undefined;
    undo(state, (tr) => {
      undone = state.apply(tr);
    });
    state = undone as EditorState;

    expect(docText(state)).toBe("aba");
  });

  test("a mirrored deletion undoes in a single step", () => {
    let state = backspaceAt(enableMirror(createState("aba")), 4);
    expect(docText(state)).toBe("b");

    let undone: EditorState | undefined;
    undo(state, (tr) => {
      undone = state.apply(tr);
    });
    state = undone as EditorState;

    expect(docText(state)).toBe("aba");
  });
});
