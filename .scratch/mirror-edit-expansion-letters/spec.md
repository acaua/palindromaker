# Mirror editing breaks around characters that normalize into multiple letters (Hangul)

Status: resolved

## Goal

Mirror editing, deletion and word insertion must keep the text a palindrome
when a source character normalizes into more than one letter. Today they
silently produce non-palindromes. The one common canonically-decomposing
multi-letter case is a Hangul syllable: `가` (U+AC00, one UTF-16 unit)
decomposes under the app's own pipeline (NFD → strip marks → lowercase) into
two letters (`ᄀ`, `ᅡ`, both `\p{L}`), so a one-keystroke Korean repro works
on the default sample text.

## Root cause

`doc-analysis.ts` correctly gives only the first normalized unit of an
expansion a document position; the second letter carries `at === undefined`.
The decoration path already handles that (`palindrome-extension.ts` scans
with `firstMappedPos`/`lastMappedPos`, pinned by the `"a각"` test), but the
mirror-edit paths assume every letter has a position:

1. **Typing an expanding character duplicates the raw char**
   (`mirror-extension.ts:79-97`): `typed.text.length === 1` passes for `가`,
   and `isLetter(normalizeText(...))` tests only the first unit, so the
   plugin inserts the same raw character at the mirror point. Repro: mirror
   editing on, `"aba"` + type `가` → `가aba가` → normalized `가aba가` →
   `isPalindrome: false`. (No whole-character insertion at the symmetric
   point can work: the correct mirror of a 2-letter expansion is its
   reversed expansion `ᅡᄀ`.)
2. **`countLettersBefore` undercounts the caret's letter-space position**
   (`mirror-edit.ts:13-21`): it counts only letters with a defined `at`, so
   expansion letters textually before the caret are dropped. With the
   palindrome doc `[가][b][ᅡᄀ]` (letters `ᄀ ᅡ b ᅡ ᄀ`,
   `at = [1, undefined, 2, 3, 4]`), a caret at doc position 3 counts as
   letter 2, not 3. Typing there puts the mirror char at `caret+1` (not a
   palindrome); word insertion plans both inserts at the same position
   (the second lands before the first) and the caret plan comes up short —
   and the invariant comment at `word-insert.ts:105` ("the two points can
   only coincide at the center, handled above") is false.
3. **Deleting an expanding character under-removes the mirror**
   (`mirror-extension.ts:101-121`): `letterAtDocPos` finds only the first
   unit's ordinal, so the delete removes the mirror _character_ of one unit
   while the other unit's mirror (a different character) survives. Repro:
   backspace the leading `[가]` out of `[가][b][ᅡᄀ]` (a real palindrome)
   → `bᅡ` → `isPalindrome: false`.
4. Whenever the correct mirror point is a letter with no position
   (`mirrorInsertDocPos` → `letters[mirror].at === undefined`),
   `mirrorEdits` returns `null` and the palindrome breaks silently — the
   benign variant of the same defect.

## Non-goals

- No change to the checker, the normalization pipeline, `doc-analysis.ts`
  mapping semantics, or the decoration path — those are correct.
- No Hangul-specific special casing: fix the letter-space accounting so any
  multi-letter normalization behaves.

## Acceptance

- Typing `가` into `"aba"` with mirror editing on keeps a palindrome.
- Typing, deleting and word-inserting with the caret after a Hangul
  syllable keep the palindrome property (letter-space positions counted by
  letter order, not by mapped positions).
- Backspacing a Hangul syllable out of a palindrome removes the full mirror.
- Unit tests in `mirror-extension.test.ts`, `mirror-edit.test.ts` and
  `word-insert.test.ts` pin each path with an expanding character; today
  none of the three files exercises one, which is why this is invisible.
- The invariant comment at `word-insert.ts:105` matches the code again.
- `pnpm check` and `pnpm test:e2e` pass.

## Comments

- Found by the 2026-12-01 full-project review; premises verified against
  the real modules (NFD expansion, `countLettersBefore` output, checker
  verdicts). Related smaller gap noted there: `mirror-word.test.ts` has no
  astral/combining case although the module exists for exactly that.

## Answer

Fixed 2026-12-01, test-first in three seams. `mirror-edit.ts` now derives
each letter's source character (`sourcePosOf`) and counts expansion
letters in `countLettersBefore`; `mirrorInsertDocPos` maps insertion
points to whole-character positions and returns `undefined` when the point
falls inside an expansion; `mirrorDeleteDocPos` became
`mirrorDeleteDocPoses`, which closes the removed-letter set over the
pairing (cascading through composed expansions) and returns the source
characters to delete. `mirror-extension.ts` types a multi-letter
character's mirror as its reversed normalization expansion, and its delete
path applies every mirrored character deletion in one transaction.
`word-insert.ts` needed no change — the corrected primitives restore its
plan (its "two points can only coincide at the center" invariant is true
again, and the comment now says why). Pinned by 16 new tests: the mirror
primitives with Hangul letter lists (`mirror-edit.test.ts`), typing /
deleting / word-inserting around "가bᅡᄀ" through the real plugin
(`mirror-extension.test.ts`), and the astral/combining `mirrorWord` case
the review also flagged (`mirror-word.test.ts`). The mid-expansion
pass-through cases are pinned too: such edits land unmirrored, and the
gap highlight shows what broke.
