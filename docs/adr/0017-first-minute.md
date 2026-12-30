---
status: accepted
---

# The first minute: blank page, mirror by default, a count instead of an error

A first visit opened on a finished sample the writer had to delete, with mirror
editing off and unexplained in the footer. Every unfinished palindrome was
painted red under "Not a palindrome", so ordinary progress read as a mistake.
The app serves first-time and experienced writers from one editor.

> [ADR-0019](0019-two-inks.md) amends this: the two named modes become
> one "Mirror as I type" switch, the hint shows only on a blank page or while
> mirroring is paused, and the restore offer moves to the footer. The blank start,
> mirroring by default, the letter count and the amber Gap stand.

## Decisions

- **Every new document starts blank.** The Sample is no longer seeded; a blank,
  never-indexed document offers it below the card ("Try an example"), next to
  the last edited document. Loading it is an ordinary, undoable edit, and the
  "that was a palindrome" strip never offers a Sample back. This replaces the
  first-run guide in ADR-0016.
- **Two named modes at the top of the card.** "Mirror as I type" is mirror
  editing on, "Write freely" is off, with one line saying what the next letter
  will do (including while mirror editing is paused). Mirror editing is on until
  the writer chooses otherwise, and the choice is remembered.
- **An unfinished text counts down.** The footer shows the fewest letters that
  would complete it (`letters-left.ts`), which is not the size of the Gap:
  "never odd or" lacks four letters. The count is not in the live region, which
  announces only the change of state. Gaps over 600 letters are not counted.
- **The editor's Gap is amber, the reader's stays red.** The span is the same;
  only a text presented as finished is shown as broken.
- **The toolbar holds what every line needs.** Status, Undo, Find words and
  Share stay on the card; Redo, Save (the favorite since
  [ADR-0018](0018-one-library.md)) and History sit behind More. The legend
  explains only the colors on screen, so a blank page has none.

## Consequences

- Save is one tap further away; the shortcut is unchanged, and drafts still
  save themselves.
- Text typed whole in the default mode is doubled; the hint line is what says
  so. E2E tests that type whole texts switch to writing freely first.
