import type { LetterSpace } from "@/lib/letter-space";

// Past this many unpaired letters the count is not worth its quadratic cost on
// a keystroke, and "1,204 letters left" would not help anyone write.
export const MAX_COUNTED_GAP = 600;

// The fewest letters that would complete the text: how many still need a
// partner when the rest is paired as well as it can be. "never odd or" needs
// four (the "even"), although its Gap spans every letter. Letters outside the
// Gap are already paired, and pairing equal outer letters is never worse, so
// only the Gap is searched. null when the Gap is too long to count.
export const lettersLeft = (
  normalized: string,
  reading: Pick<LetterSpace, "gap" | "textAt">,
): number | null => {
  if (reading.gap === undefined) return 0;
  const [from, to] = reading.gap;
  const size = to - from + 1;
  if (size > MAX_COUNTED_GAP) return null;

  const letters = reading.textAt.slice(from, to + 1).map((at) => normalized.codePointAt(at));
  // least[end] is the answer for letters start..end, built from the shorter
  // ranges: `inner` holds start+1..end-1 from the previous row
  const least = Array.from({ length: size }, () => 0);
  for (let start = size - 2; start >= 0; start--) {
    let inner = 0;
    for (let end = start + 1; end < size; end++) {
      const below = least[end];
      least[end] = letters[start] === letters[end] ? inner : 1 + Math.min(below, least[end - 1]);
      inner = below;
    }
    // the next row's range start..start is a lone letter: its own mirror
    least[start] = 0;
  }
  return least[size - 1];
};
