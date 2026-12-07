import { isLetter, normalizeText } from "@/lib/check-palindrome";
import { letterCountOf } from "@/lib/letters";
import { MAX_DOCUMENT_TEXT, MIN_VERSION_LETTERS } from "@/lib/versions";

// How long a document must hold still before a version is recorded, and when
// a change counts as replacing the draft. Pure, so the rules are testable
// without an editor.

export const VERSION_IDLE_MS = 5000;
// a boundary only counts for a draft long enough to be worth keeping; shorter
// texts would capture every backspace through three letters
export const BOUNDARY_MIN_LETTERS = 5;

export const shouldCaptureVersion = (text: string): boolean =>
  text.trim() !== "" &&
  text.length <= MAX_DOCUMENT_TEXT &&
  letterCountOf(text) >= MIN_VERSION_LETTERS;

const shingles = (text: string, size = 3): Set<string> => {
  const letters = Array.from(normalizeText(text)).filter(isLetter);
  const result = new Set<string>();
  for (let index = 0; index + size <= letters.length; index += 1) {
    result.add(letters.slice(index, index + size).join(""));
  }
  return result;
};

// Clearing, select-all-and-type, or a wholesale rewrite: almost none of the
// previous reading's three-letter runs survive, so the text being replaced is
// worth keeping as a version.
export const mostlyReplaced = (previous: string, next: string): boolean => {
  if (letterCountOf(previous) < BOUNDARY_MIN_LETTERS) return false;
  const before = shingles(previous);
  if (before.size === 0) return false;
  const after = shingles(next);
  let shared = 0;
  for (const shingle of before) {
    if (after.has(shingle)) shared += 1;
  }
  return shared <= Math.floor(before.size * 0.1);
};
