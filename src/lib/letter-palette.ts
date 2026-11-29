// The one palette every letter surface paints with. The editor's decorations,
// the reader's spans and both legends used to carry their own copies of these
// class names, so a colour change (or the lone-center rule) had to be made in
// several places by hand. The names stay here; src/styles/globals.css and the
// e2e assertions consume them downstream.

export type CenterHalf = "left" | "right" | "both";

// "pivot" is the selected letter (the caret in the editor, the tapped letter
// in the reader); "mirror" is its partner. A lone center is both at once.
export type MirrorSide = "pivot" | "mirror" | "both";

export const CENTER_BACKGROUND = "bg-blue-200";
export const GAP_BACKGROUND = "bg-red-300";
export const PIVOT_BACKGROUND = "bg-purple-200";
export const MIRROR_BACKGROUND = "bg-purple-400";

export interface LetterRole {
  center?: CenterHalf;
  gap?: boolean;
  mirror?: MirrorSide;
}

// the classes for one letter's role, in a stable order; an empty role is ""
export const letterClasses = ({ center, gap, mirror }: LetterRole = {}): string => {
  const classes: string[] = [];
  if (center === "left" || center === "both") classes.push("pm-center1");
  if (center === "right" || center === "both") classes.push("pm-center2");
  if (center !== undefined) classes.push(CENTER_BACKGROUND);
  if (gap) classes.push(GAP_BACKGROUND);
  if (mirror === "pivot" || mirror === "both") classes.push(PIVOT_BACKGROUND);
  if (mirror === "mirror" || mirror === "both") classes.push(MIRROR_BACKGROUND);
  return classes.join(" ");
};

// the editor decorates a center as one half or both; both spellings come from
// the same rule so the editor and the reader cannot disagree
export const CENTER_CLASSES: Record<CenterHalf, string> = {
  left: letterClasses({ center: "left" }),
  right: letterClasses({ center: "right" }),
  both: letterClasses({ center: "both" }),
};
