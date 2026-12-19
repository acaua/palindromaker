export interface PalindromeResult {
  isPalindrome: boolean;
  mirror: Array<number | undefined>;
  // innermost pair of matching letters, undefined when nothing matched
  center: [number, number] | undefined;
  // inclusive range of the letters that could not be paired, undefined
  // while the text still reads the same both ways
  gap: [number, number] | undefined;
  normalizedText: string;
}

export const isLetter = (char: string): boolean => /^\p{L}/u.test(char);

// A string split into Unicode code points, each with its UTF-16 span. The
// checker and letter-space walk these units, so an astral letter is one
// letter even though it occupies two UTF-16 code units.
export interface TextUnit {
  char: string;
  start: number;
  end: number;
}

export const codePointUnits = (text: string): TextUnit[] => {
  const units: TextUnit[] = [];
  for (let offset = 0; offset < text.length;) {
    const codePoint = text.codePointAt(offset) ?? 0;
    const length = codePoint > 0xffff ? 2 : 1;
    units.push({ char: text.slice(offset, offset + length), start: offset, end: offset + length });
    offset += length;
  }
  return units;
};

// decomposes, drops combining marks, lowercases and folds Greek final sigma
// to the medial form. The final-sigma fold makes the result independent of
// context: whole-text lowercasing turns a word-final "Σ" into "ς" while
// per-code-point normalization leaves it "σ". Without the fold, the checker
// and the editor/reader would disagree on whether "ΑΣ ΣΑ" is a palindrome.
// Safe to apply one character at a time (analyzeDoc does, to keep text
// indexes aligned with document positions), where it can also normalize to
// nothing.
export const normalizeText = (text: string): string =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/ς/g, "σ");

// The per-code-point normalization both analyzers walk. For each Unicode code
// point of the source, `units` is what the checker sees — empty for a bare
// combining mark, several code points when one expands. Keeping the source
// offset lets each caller map the output back to where it came from (a
// document position for the editor, a grapheme for the reader), so the walk
// itself lives in one place.
export function* normalizedUnits(source: string): Generator<{ offset: number; units: string }> {
  for (const unit of codePointUnits(source)) {
    yield { offset: unit.start, units: normalizeText(unit.char) };
  }
}

const checkPalindrome = (text: string): PalindromeResult => {
  const normalizedText = normalizeText(text);
  const units = codePointUnits(normalizedText);
  let isPalindrome = true;
  const mirror: Array<number | undefined> = Array.from({
    length: normalizedText.length,
  });
  let center: [number, number] | undefined = undefined;
  let gap: [number, number] | undefined = undefined;

  let i = 0;
  let j = units.length - 1;

  while (i <= j) {
    const left = units[i];
    const right = units[j];
    if (!isLetter(left.char)) {
      i = i + 1;
      continue;
    }
    if (!isLetter(right.char)) {
      j = j - 1;
      continue;
    }

    if (left.char === right.char) {
      mirror[left.start] = right.start;
      mirror[right.start] = left.start;
      center = [left.start, right.start];
      i = i + 1;
      j = j - 1;
      continue;
    }

    // the outermost letters that disagree bound everything still unpaired
    isPalindrome = false;
    gap = [left.start, right.start];
    break;
  }

  return { isPalindrome, mirror, center, gap, normalizedText };
};

export default checkPalindrome;
