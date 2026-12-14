---
status: accepted
---

# The checker counts Unicode code points, with UTF-16 spans

The checker walked UTF-16 code units. A BMP letter was one unit, but an
astral letter (for example the Deseret `𐐀`) is a surrogate pair: neither half
is a letter, so the editor reported "no letters" while the library's count
could still call the same text a palindrome. The earlier consistency fix made
the library ignore astral letters too; that removed the contradiction but
also made a real letter invisible everywhere.

## Decisions

- **`codePointUnits()` is the shared text walk.** It splits normalized text
  into Unicode code points and keeps each unit's UTF-16 `start`/`end`, so the
  checker compares whole letters while the public indexes stay in UTF-16.
- **`checkPalindrome` pairs code points.** `mirror` remains an array indexed
  by normalized UTF-16 index, with entries at each letter's start; `center`
  and `gap` are UTF-16 start indexes. A surrogate's second code unit has no
  separate letter entry.
- **Letter-space walks the same code points.** `ordinalAt` is set at each
  letter's start, `textAt` stores starts, and Center/Gap convert through those
  starts. The caller's coordinate (`doc-analysis` document position or
  `reader-analysis` grapheme) is unchanged.
- **Normalization walks source code points.** `normalizedUnits` yields one
  entry per source code point. `doc-analysis` appends every normalized code
  point, gives the first unit the document position, and records one
  position per UTF-16 unit; `reader-analysis` maps every UTF-16 unit back to
  its grapheme. An astral letter therefore maps cleanly in both surfaces.
- **`letters.ts` counts normalized code points.** Library counts, dedupe keys
  and `readsBothWays` now agree with the editor and reader for astral text.
- **`palindrome-extract` already walked code points**, so it needed no change;
  the extraction agreement tests now include astral letters.

## Consequences

- `𐐀𐐀` is a two-letter palindrome in the editor, the reader and the library;
  its center is the pair `[0, 2]` in UTF-16 indexes and the reading is one
  letter per surrogate pair.
- Existing BMP behavior is unchanged: accents, combining marks, Hangul
  expansion letters and emoji keep their previous mappings.
- Tests pin astral pairs, a lone astral center, document positions, reader
  graphemes, letter-space ordinals, library counts and extraction.
