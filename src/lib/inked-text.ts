import type { DocumentMeta } from "@/lib/documents";
import { letterClasses } from "@/lib/letter-palette";
import { letterCountOf, letterKeyOf } from "@/lib/letters";
import { lettersLeft } from "@/lib/letters-left";
import { analyzeReaderText } from "@/lib/reader-analysis";

// A text as a card shows it: on one paragraph, painted with the letter classes
// but with nothing to tap. Neighbors painted alike share a run, so a card
// holds a handful of elements instead of one per letter.
export interface InkedRun {
  // offset in the text, a stable key
  start: number;
  text: string;
  className: string;
}

const onOneLine = (text: string): string => text.replace(/\s+/g, " ").trim();

const paint = (text: string): { runs: InkedRun[]; left: number | null } => {
  const { lines, reading, normalized } = analyzeReaderText(text);
  const runs: InkedRun[] = [];
  let start = 0;
  for (const { value, role } of lines.flatMap((line) => line.graphemes)) {
    const className = letterClasses({
      ink: role.ink,
      center: role.center,
      gap: role.gap ? "open" : undefined,
    });
    const last = runs.at(-1);
    if (last?.className === className) last.text += value;
    else runs.push({ start, text: value, className });
    start += value.length;
  }
  return { runs, left: lettersLeft(normalized, reading) };
};

export const inkedText = (text: string): InkedRun[] => paint(onOneLine(text)).runs;

export interface InkedPreview {
  runs: InkedRun[];
  // letters still without a partner; null when the preview cannot tell
  left: number | null;
}

// A library card has only the index: the start of the text, its letter count
// and its verdict. That is enough to paint a palindrome, whose unseen end
// repeats its start. The end of a long unfinished text is unknown, so all of
// it is marked as unfinished.
export const inkedPreview = ({
  preview,
  isPalindrome,
  letterCount,
}: Pick<DocumentMeta, "preview" | "isPalindrome" | "letterCount">): InkedPreview => {
  const seen = letterCountOf(preview);
  if (seen >= letterCount) return paint(preview);

  const whole = (className: string) => [{ start: 0, text: preview, className }];
  if (!isPalindrome) return { runs: whole(letterClasses({ gap: "open" })), left: null };
  if (seen * 2 < letterCount) return { runs: whole(letterClasses({ ink: "first" })), left: 0 };

  const ending = Array.from(letterKeyOf(preview))
    .slice(0, letterCount - seen)
    .reverse()
    .join("");
  const runs = paint(`${preview}${ending}`)
    .runs.filter((run) => run.start < preview.length)
    .map((run) => ({ ...run, text: run.text.slice(0, preview.length - run.start) }));
  return { runs, left: 0 };
};
