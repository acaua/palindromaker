# 03 Mirror arc in the editor

Status: resolved
Blocked by: 01

One piece of drawing code, used here and by `05`. Prototype it on a long text first.

- The word is the run of letters at the cursor; its stretch comes from
  `letter-space.ts`, never from comparing words. A word across the center is cut
  there: in "never odd or even", "od" joins "d o". Without that rule the arc would
  almost never show while mirroring, since the cursor is then usually at the center.
- Paths:
  - same line: a curve below it, shallow enough to clear any line beneath;
  - next line: through the space between them;
  - farther apart: a bow behind the text, with a gap around each letter it passes;
  - a stretch that wraps is underlined on both lines, with the arc to its longer
    part.
- The arc and its underlines take the other half's color, changing over at the center.
- No arc for a lone center, for a selection, or when a letter has no mirror.
- It waits about 600ms after typing and shows at once on a cursor move.
- It is hidden from assistive tech, never blocks a tap or selection, and follows
  resize, wrapping and font loading.

Done when unit tests cover the word-to-stretch mapping (accents, astral letters, a
lone center, a word across the center, unfinished text), and a 2,000-letter text
types as smoothly as before.
