import { describe, expect, test } from "vite-plus/test";

import { buildDoc } from "@/test/schema";
import type { Letter } from "@/lib/letter-space";
import {
  countLettersBefore,
  letterAtDocPos,
  mirrorDeleteDocPoses,
  mirrorInsertDocPos,
  sourceCharLengthAt,
} from "./mirror-edit";

// the letters analyzeDoc produces: their doc positions in order, with
// punctuation and block separators skipped (doc-analysis.test.ts checks the
// positions themselves)
const letterList = (positions: Array<number | undefined>): Letter[] =>
  positions.map((at, ordinal) => ({ ordinal, text: ordinal, at, mirror: undefined }));

// pair the letters the way the checker pairs a palindrome reading:
// outermost first, the middle letter (or pair) mirroring itself
const mirrored = (letters: Letter[]): Letter[] =>
  letters.map((letter, ordinal, all) => ({ ...letter, mirror: all.length - 1 - ordinal }));

const aba = mirrored(letterList([1, 2, 3])); // "aba"
const punctuation = letterList([1, 4]); // "a, a!"
const twoBlocks = mirrored(letterList([1, 2, 5, 6])); // "ab\nba"

// "가bᅡᄀ": a real palindrome whose leading character, the Hangul
// syllable "가", normalizes into two letters (ᄀ ᅡ) sharing doc position 1
const hangul = mirrored(letterList([1, undefined, 2, 3, 4]));

describe("countLettersBefore", () => {
  test("counts only letters before the doc position", () => {
    expect(countLettersBefore(twoBlocks, 0)).toBe(0);
    expect(countLettersBefore(twoBlocks, 1)).toBe(0);
    expect(countLettersBefore(twoBlocks, 4)).toBe(2);
    expect(countLettersBefore(twoBlocks, 6)).toBe(3);
    expect(countLettersBefore(twoBlocks, 7)).toBe(4);
  });

  test("counts expansion letters against their source character", () => {
    // a letter a normalization expanded into keeps no position of its own,
    // but it still sits inside its source character: a caret past that
    // character has passed both letters
    expect(countLettersBefore(letterList([1, undefined, 3]), 1)).toBe(0);
    expect(countLettersBefore(letterList([1, undefined, 3]), 2)).toBe(2);
    expect(countLettersBefore(letterList([1, undefined, 3]), 4)).toBe(3);
  });
});

describe("letterAtDocPos", () => {
  test("finds the letter starting at a doc position", () => {
    expect(letterAtDocPos(aba, 1)).toBe(0);
    expect(letterAtDocPos(aba, 3)).toBe(2);
  });

  test("returns undefined for non-letter positions", () => {
    // doc position 2 holds the "," of "a, a!"
    expect(letterAtDocPos(punctuation, 2)).toBeUndefined();
  });
});

describe("mirrorInsertDocPos", () => {
  test("insertion at the end mirrors to the start", () => {
    // 3 letters, all before the end of the text
    expect(mirrorInsertDocPos(aba, 3)).toBe(1);
  });

  test("insertion at the start mirrors to after the last letter", () => {
    expect(mirrorInsertDocPos(aba, 0)).toBe(4);
  });

  test("insertion in the middle mirrors around the center", () => {
    expect(mirrorInsertDocPos(aba, 1)).toBe(3);
    expect(mirrorInsertDocPos(aba, 2)).toBe(2);
  });

  test("punctuation between letters does not shift the mirror", () => {
    // letters "aa": typing next to a letter duplicates it adjacently
    expect(mirrorInsertDocPos(punctuation, 1)).toBe(4);
    expect(mirrorInsertDocPos(punctuation, 2)).toBe(1);
    expect(mirrorInsertDocPos(punctuation, 0)).toBe(5);
  });

  test("works across block separators", () => {
    expect(mirrorInsertDocPos(twoBlocks, 2)).toBe(5);
    expect(mirrorInsertDocPos(twoBlocks, 4)).toBe(1);
    expect(mirrorInsertDocPos(twoBlocks, 0)).toBe(7);
  });

  test("empty text has no mirror position", () => {
    expect(mirrorInsertDocPos(letterList([]), 0)).toBeUndefined();
  });

  test("insertion at the start mirrors to after an expansion's source character", () => {
    // "가": both letters share the source character at position 1, so the
    // mirror of the text's start is right after it
    expect(mirrorInsertDocPos(letterList([1, undefined]), 0)).toBe(2);
  });

  test("insertion at the start mirrors to after an astral final character", () => {
    // "a𐐀": the astral final letter starts at doc position 2 and occupies
    // two UTF-16 units, so the mirror of the start is 4, not 3 (inside it)
    const astralEnd = mirrored(letterList([1, 2]));
    expect(mirrorInsertDocPos(astralEnd, 0, (pos) => (pos === 2 ? 2 : 1))).toBe(4);
  });

  test("a mirror point inside an expansion has no whole-character position", () => {
    // "가a": insertion at letter 2 (after both letters of "가") mirrors to
    // the point between them — inside the source character
    expect(mirrorInsertDocPos(letterList([1, undefined, 3]), 2)).toBeUndefined();
  });
});

describe("mirrorDeleteDocPoses", () => {
  test("deleting an outer letter mirrors to the opposite side", () => {
    expect(mirrorDeleteDocPoses(aba, 0)).toEqual([3]);
    expect(mirrorDeleteDocPoses(aba, 2)).toEqual([1]);
  });

  test("deleting the center letter has no mirror", () => {
    expect(mirrorDeleteDocPoses(aba, 1)).toEqual([]);
  });

  test("works across block separators", () => {
    expect(mirrorDeleteDocPoses(twoBlocks, 0)).toEqual([6]);
    expect(mirrorDeleteDocPoses(twoBlocks, 3)).toEqual([1]);
  });

  test("deleting a composed expansion removes its mirror's characters", () => {
    // backspacing the leading "가" must delete both precomposed jamo, not
    // just one unit of one of them
    expect(mirrorDeleteDocPoses(hangul, 0)).toEqual([3, 4]);
  });

  test("deleting a letter mirrored into an expansion removes the whole character and cascades", () => {
    // the trailing ᄀ pairs with the ᄀ inside the leading "가"; deleting
    // that character takes the ᅡ with it, whose own mirror is the other ᅡ
    expect(mirrorDeleteDocPoses(hangul, 4)).toEqual([1, 3]);
  });

  test("deleting a precomposed letter cascades to the whole mirror side", () => {
    // deleting the ᅡ removes the leading "가" and the trailing ᄀ: only
    // the center b survives
    expect(mirrorDeleteDocPoses(hangul, 3)).toEqual([1, 4]);
  });

  test("deleting the center letter of a Hangul palindrome has no mirror", () => {
    expect(mirrorDeleteDocPoses(hangul, 2)).toEqual([]);
  });
});

describe("sourceCharLengthAt", () => {
  const doc = buildDoc("𐐀a");

  test("reports two units for an astral source character", () => {
    expect(sourceCharLengthAt(doc, 1)).toBe(2);
  });

  test("reports one unit for a BMP source character", () => {
    // after the astral letter at position 1, "a" starts at position 3
    expect(sourceCharLengthAt(doc, 3)).toBe(1);
  });
});
