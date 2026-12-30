import type { CenterHalf, Ink } from "@/lib/letter-space";

// The one vocabulary every letter surface paints with. A letter's roles become
// the class names below; src/styles/globals.css owns their colors and which
// one wins when a letter has several. The e2e assertions use the same names.

export type MirrorSide = "pivot" | "mirror" | "both";

export interface LetterRole {
  // the half of a matched text the letter belongs to; none inside the Gap
  ink?: Ink;
  // painted as a solid block: only for a finished palindrome
  center?: CenterHalf;
  // "open" is a Gap in a text still being written, "broken" one in a
  // finished text
  gap?: "open" | "broken";
  // one of the two letters that disagree
  clash?: boolean;
  // the caret's letter, its mirror, or a lone center that is both
  mirror?: MirrorSide;
}

// the classes for one letter's role, in a stable order; an empty role is "".
// Color is never the only cue: a center is a solid block, an open gap has a
// dashed underline, a broken one hatching, a clash black blocks, the caret's
// letter a solid underline and its mirror a dotted one.
export const letterClasses = ({ ink, center, gap, clash, mirror }: LetterRole = {}): string => {
  const classes: string[] = [];
  if (ink !== undefined) classes.push(`letter-${ink}`);
  if (gap !== undefined) classes.push(`letter-${gap}`);
  if (clash) classes.push("letter-clash");
  if (center !== undefined) {
    classes.push(center === "right" ? "letter-center-second" : "letter-center-first");
  }
  if (mirror !== undefined) {
    // a tint under a solid block's white letter would hide it
    if (center === undefined && ink !== undefined) classes.push(`letter-tint-${ink}`);
    classes.push(mirror === "mirror" ? "letter-mirror" : "letter-pivot");
  }
  return classes.join(" ");
};
