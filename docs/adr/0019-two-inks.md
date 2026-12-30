---
status: accepted
---

# Two inks and one arc

The interface was tidy but generic, and its highlights marked single letters without showing what a palindrome is. The first half of a matched text is now violet and the second green, the center is a solid block, and one arc joins the word at the cursor to the stretch that mirrors it. Color therefore explains the text rather than decorating it.

## Considered options

- **Book-like serif, typewriter, letter tiles, one accent color.** Each was pleasant, but none showed where the text turns.
- **Blue and red.** Livelier, but red then cannot mean an error.
- **An arc for every mirrored word.** They tangle as soon as the text wraps, and many palindromes have no word that mirrors another whole word.
- **An arc that is always on.** With mirroring on, both ends move at every keystroke.

## Consequences

- The type is proportional, so mirrored letters no longer line up in columns. Kerning is off on the text, because WebKit moves letters when a highlight passes through kerned ones.
- When its ends are on distant lines, the arc bows behind the text, with a gap around each letter it passes. Going around the margin, the first plan, ran under half of each line and looked like a long underline.
- The arc and its underlines take the other half's ink: green at a violet word, violet at a green one. It stands out from the text it crosses, and leaves each word in the color of the one it leads to. It is the one place where an ink does not name the half it is in.
- The center block appears only once a text is finished, and gives way to tints while the cursor touches it, which would otherwise be hidden between two dark blocks.
- The two inks are fairly close in brightness, so they are never the only cue: the center block, underlines and hatching carry the same meaning.
- This replaces the two named writing modes, the one-line hint's permanent place and the "that was a palindrome" strip from [ADR-0017](0017-first-minute.md).
