import { normalizedUnits } from "@/lib/check-palindrome";
import { buildLetterSpace, centerHalves } from "@/lib/letter-space";
import type { CenterHalf, Ink } from "@/lib/letter-space";

// the reader's one analysis: the shared raw text seen the way the editor and
// the checker see it, but rendered as stable grapheme clusters. Segmentation
// matches src/lib/mirror-word.ts (an emoji or a base+mark cluster stays a
// single span; a plain code-unit split would cut it apart).
const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

export interface GraphemeRole {
  // the half this grapheme belongs to, punctuation included; none in the gap
  ink?: Ink;
  // which half of the center this grapheme is; "both" when a lone letter is
  // its own center. Only in a palindrome: a broken text has no center
  center?: CenterHalf;
  // inside the span the reading failed to pair
  gap?: boolean;
  // one of the two letters that disagree
  clash?: boolean;
}

export interface ReaderGrapheme {
  // position in the flat reading order, for stable keys and pivot selection
  index: number;
  value: string;
  role: GraphemeRole;
  // the mirror step this grapheme activates on tap, when it belongs to one
  step: number | undefined;
}

export interface ReaderLine {
  // stable line number, for keys
  id: number;
  graphemes: ReaderGrapheme[];
}

export interface ReaderStep {
  // flat grapheme indexes the step tints, in reading order
  graphemes: number[];
  // the innermost step — always last, and the step the reader opens on Prev
  center: boolean;
  // a lone center: one letter that is its own mirror (an odd-length
  // palindrome). An even palindrome's innermost step is a center *pair*.
  loneCenter: boolean;
}

export interface ReaderAnalysis {
  lines: ReaderLine[];
  // ordered outermost pair -> innermost; the center is last. Empty unless
  // the text reads the same both ways
  steps: ReaderStep[];
  // steps that are pairs: a lone center is not one. What the reader gates its
  // controls on and what the "Pair n of m" label counts
  pairCount: number;
  hasLetters: boolean;
  isPalindrome: boolean;
  // the two letters that disagree first, as written, in reading order
  clash: [string, string] | undefined;
}

// the reader's current mirror step: `step` indexes `ReaderAnalysis.steps`,
// `pivot` is the flat grapheme index of the selected occurrence
export interface ActiveStep {
  step: number;
  pivot: number;
}

// Builds the model without touching ProseMirror: the shared text is a plain
// string, so no document positions are needed. The verdict, Center and Gap
// still come from the one checker, through the same letter-space module the
// editor uses — only the coordinate differs (a grapheme here, a document
// position there). The reader joins its lines without block separators, where
// `doc-analysis.ts` inserts "\n" between textblocks; a newline is not a
// letter, so the reading is identical.
export const analyzeReaderText = (raw: string): ReaderAnalysis => {
  const lines: ReaderLine[] = [];
  const graphemes: ReaderGrapheme[] = [];
  // normalized text, index-aligned with textGrapheme (the checker's view)
  let normalized = "";
  // normalized text index -> flat grapheme index
  const textGrapheme: number[] = [];

  for (const line of raw.split("\n")) {
    const lineGraphemes: ReaderGrapheme[] = [];
    for (const { segment } of segmenter.segment(line)) {
      const index = graphemes.length + lineGraphemes.length;
      const grapheme: ReaderGrapheme = {
        index,
        value: segment,
        role: {},
        step: undefined,
      };
      lineGraphemes.push(grapheme);
      // normalize by code point, exactly as doc-analysis.ts does: a
      // character can normalize to nothing (a bare combining mark) or to
      // several code points, and only the checker's own view may decide
      // letters. An astral unit occupies two text indexes, both pointing
      // back to this grapheme.
      for (const { units } of normalizedUnits(segment)) {
        for (const unit of units) {
          for (let i = 0; i < unit.length; i++) {
            textGrapheme.push(index);
            normalized += unit[i];
          }
        }
      }
    }
    lines.push({ id: lines.length, graphemes: lineGraphemes });
    graphemes.push(...lineGraphemes);
  }

  const reading = buildLetterSpace(normalized, (textIndex) => textGrapheme[textIndex]);
  const graphemeOf = (ordinal: number): number | undefined => reading.letters[ordinal]?.at;

  const center = reading.center;
  const halves = centerHalves(center);
  if (reading.isPalindrome && center && halves) {
    const start = graphemeOf(center[0]);
    const end = graphemeOf(center[1]);
    if (start !== undefined) graphemes[start].role.center = halves.start;
    if (end !== undefined && end !== start) graphemes[end].role.center = halves.end;
  }
  if (reading.inks) {
    const { firstEnd, secondStart } = reading.inks;
    for (const [textIndex, index] of textGrapheme.entries()) {
      const { role } = graphemes[index];
      if (textIndex < firstEnd) role.ink ??= "first";
      else if (textIndex >= secondStart) role.ink ??= "second";
    }
  }
  // the gap covers punctuation between the outermost disagreeing letters too,
  // so every normalized unit in the checker's range marks its grapheme
  if (reading.gapText) {
    const [gapStart, gapEnd] = reading.gapText;
    for (let i = gapStart; i <= gapEnd; i++) {
      const grapheme = textGrapheme[i];
      if (grapheme !== undefined) graphemes[grapheme].role.gap = true;
    }
  }

  let clash: ReaderAnalysis["clash"];
  if (reading.gap) {
    const [start, end] = reading.gap.map(graphemeOf);
    if (start !== undefined && end !== undefined) {
      graphemes[start].role.clash = true;
      graphemes[end].role.clash = true;
      clash = [graphemes[start].value, graphemes[end].value];
    }
  }

  // one step per pair, taken on the lower ordinal; a lone center is its own
  // mirror. Sorting by span puts the outermost pair first and the center last.
  const steps: ReaderStep[] = [];
  if (reading.isPalindrome && reading.letters.length > 0) {
    const entries: Array<{ ordinals: number[]; span: number }> = [];
    for (const letter of reading.letters) {
      if (letter.mirror === undefined || letter.mirror < letter.ordinal) continue;
      entries.push({
        ordinals:
          letter.mirror === letter.ordinal ? [letter.ordinal] : [letter.ordinal, letter.mirror],
        span: letter.mirror - letter.ordinal,
      });
    }
    entries.sort((a, b) => b.span - a.span);

    for (const [stepIndex, entry] of entries.entries()) {
      steps.push({
        graphemes: [
          ...new Set(
            entry.ordinals
              .map((ordinal) => graphemeOf(ordinal))
              .filter((index): index is number => index !== undefined),
          ),
        ],
        center: stepIndex === entries.length - 1,
        loneCenter: entry.ordinals.length === 1,
      });
      for (const ordinal of entry.ordinals) {
        const index = graphemeOf(ordinal);
        if (index === undefined) continue;
        if (graphemes[index].step === undefined) graphemes[index].step = stepIndex;
      }
    }
  }

  return {
    lines,
    steps,
    pairCount: steps.filter((step) => !step.loneCenter).length,
    hasLetters: reading.letters.length > 0,
    isPalindrome: reading.isPalindrome,
    clash,
  };
};
