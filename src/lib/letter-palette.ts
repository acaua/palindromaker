import type { CenterHalf } from "@/lib/letter-space";

// The one palette every letter surface paints with. The editor's decorations,
// the reader's spans and both legends used to carry their own copies of these
// class names, so a colour change (or the lone-center rule) had to be made in
// several places by hand. The names stay here; src/styles/globals.css and the
// e2e assertions consume them downstream.

export type MirrorSide = "pivot" | "mirror" | "both";

export const CENTER_BACKGROUND = "bg-blue-200";
export const GAP_BACKGROUND = "bg-red-300";
// the same Gap while the text is still being written: what is left to match,
// not a mistake. The reader keeps the red one for a finished text.
export const OPEN_GAP_BACKGROUND = "bg-amber-100";
export const PIVOT_BACKGROUND = "bg-purple-200";
export const MIRROR_BACKGROUND = "bg-purple-400";

// Non-colour cues: each role also has its own underline style so the
// highlights never rely on colour alone. The centre already has brackets.
export const GAP_CUE =
  "underline decoration-wavy decoration-red-700 decoration-2 underline-offset-4";
export const OPEN_GAP_CUE =
  "underline decoration-dashed decoration-amber-700 decoration-2 underline-offset-4";
export const PIVOT_CUE = "underline decoration-purple-800 decoration-2 underline-offset-4";
export const MIRROR_CUE =
  "underline decoration-dotted decoration-purple-800 decoration-2 underline-offset-4";

export const GAP_CLASSES = `${GAP_BACKGROUND} ${GAP_CUE}`;
export const OPEN_GAP_CLASSES = `${OPEN_GAP_BACKGROUND} ${OPEN_GAP_CUE}`;
export const PIVOT_CLASSES = `${PIVOT_BACKGROUND} ${PIVOT_CUE}`;
export const MIRROR_CLASSES = `${MIRROR_BACKGROUND} ${MIRROR_CUE}`;

export interface LetterRole {
  center?: CenterHalf;
  // "open" is a Gap in a text still being written
  gap?: boolean | "open";
  mirror?: MirrorSide;
}

// the classes for one letter's role, in a stable order; an empty role is ""
export const letterClasses = ({ center, gap, mirror }: LetterRole = {}): string => {
  const classes: string[] = [];
  if (center === "left" || center === "both") classes.push("pm-center1");
  if (center === "right" || center === "both") classes.push("pm-center2");
  if (center !== undefined) classes.push(CENTER_BACKGROUND);
  if (gap === "open") classes.push(OPEN_GAP_BACKGROUND, OPEN_GAP_CUE);
  else if (gap) classes.push(GAP_BACKGROUND, GAP_CUE);
  if (mirror === "pivot" || mirror === "both") classes.push(PIVOT_BACKGROUND, PIVOT_CUE);
  if (mirror === "mirror" || mirror === "both") classes.push(MIRROR_BACKGROUND, MIRROR_CUE);
  return classes.join(" ");
};

// the editor decorates a center as one half or both; both spellings come from
// the same rule so the editor and the reader cannot disagree
export const CENTER_CLASSES: Record<CenterHalf, string> = {
  left: letterClasses({ center: "left" }),
  right: letterClasses({ center: "right" }),
  both: letterClasses({ center: "both" }),
};
