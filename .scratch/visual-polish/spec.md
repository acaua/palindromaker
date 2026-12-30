# Visual polish before launch

Status: ready-for-agent

Confirmed by the owner on 2026-12-30, including the three choices below.

## Goal

A wider public launch that expects only a few users, so: public quality, no work
on scale. When needs conflict, the experienced palindromist wins, as long as a
newcomer can still finish one palindrome unaided. Phones lead for reading and
sharing; desktop leads for long writing; writing on a phone must work properly.

## Decisions

### Look ([ADR-0019](../../docs/adr/0019-two-inks.md))

- The page is a pale green, the text sits on a white rounded sheet, and the type
  is Bricolage Grotesque, self-hosted.
- **Two inks.** The first half of a matched text is violet, the second green.
  The center is a solid block with white letters: violet and green for a pair,
  violet for a lone center.
- **Cursor.** The letter at the cursor and its mirror are tinted while typing.
  They keep a solid and a dotted underline, so color is not the only cue.
- **Mirror arc.** One arc joins the word at the cursor to the stretch that
  mirrors it. It appears after a pause or a cursor move, never mid-typing.
- **Unfinished text** (editor) keeps the amber Gap with its dashed underline.
- **Broken text** (reader) has dark letters on light hatching, with a black block
  on each letter of the Clash and a status naming it: "r" and "l" don't match.
- No dark mode at launch; colors are named by role so one can be added.

**Letter rules**, for every surface:

- Punctuation takes the ink of its half.
- The letter "at the cursor" is the one before it, or the one after when nothing is
  before it. Today it is always the one after, so a writer at the end of the text
  sees no mirror at all.
- The center block shows only on a finished palindrome. Today an unfinished text also
  marks a center, which a solid block would make look final.
- While the cursor touches the center, its letters are tinted instead of solid: the
  cursor cannot be seen between two dark blocks.
- On distant lines the arc bows behind the text, with a gap around each letter it
  passes. The arc and its underlines take the other half's color.

| Role                  | Value     | Contrast                    |
| --------------------- | --------- | --------------------------- |
| Page                  | `#e3efec` |                             |
| Main text and buttons | `#3b1673` | 11.5 on the page            |
| First ink             | `#4c1d95` | 11.0 on white, 7.2 on tint  |
| Second ink and links  | `#0b6e5f` | 6.2 on white, 5.2 on page   |
| Secondary text        | `#4d5f62` | 5.7 on the page             |
| First cursor tint     | `#d8cdea` |                             |
| Second cursor tint    | `#cfe5df` | lighter than in the mockups |
| Unfinished            | `#fdeebb` | with a `#a16207` dash       |
| Broken letters        | `#3d4152` | 7.8 on a hatch line         |

The second tint is lighter than drawn because `#bfdcd6` gave the green ink only
4.2:1.

### Editor

- One row above the sheet: title on the left, the **Mirror as I type** switch on
  the right (layout A1). A long title is cut short until it is focused.
- The tagline and "Start typing, or try an example" show only on a blank page, below
  the writing line, so the first letter moves nothing. The empty title field appears
  once there are letters; an existing title always shows.
- The one-line hint shows only on a blank page or while mirroring is paused.
- The restore offer moves into the footer beside the letter count, so the text
  never moves. It stays until used, until another palindrome is finished, or until
  the writer leaves. It has no Dismiss.
- Undo, More and Share stay in the footer, with Find words whenever the finder is
  closed.
- On desktop the finder can be closed. It is open by default and the choice is
  remembered, separately from the phone's.
- **Finishing moment:** the center pops once and Share lights up. Only with
  mirroring off, or when a challenge is completed. People who ask for less motion
  get the final state at once.

### Phone finder ([ADR-0020](../../docs/adr/0020-phone-finder-sheet.md))

- A sheet with the current line pinned above it and one row of controls.
- After a pick the word lands in the pinned line, the keyboard closes and the sheet
  stays open for another.
- It must work at 390×844, 375×667 and 320×568 with the keyboard open, showing at
  least three full 44px rows. On its side there is no room for that: the line and
  the search share a row and results become a sideways strip.

### Reader

- The text fills the screen; **Make your own** is the main button and **Copy text**
  the quiet one. "Edit this" stays available for a shared or library text.
- It opens with the first word's arc and tinted pair already showing, so the idea
  is visible before any tap. This moves neither focus nor scroll.
- Tapping a letter or stepping moves the tints and the arc. Broken text has no arc or
  steps; the clash and its status explain it.

### Share images

- **The fold** (default), **Poster** and **Arcs** replace Paper, Violet, Editorial
  and Ink.
- The fold never breaks a word. The word holding the center gets its own line
  across both colors, at 1.25× on short texts and 1.4× on long ones, and shrinks if
  it would not fit. When the center falls between words, the fold runs between
  the two lines.
- Arcs is offered only when the text fits on one line.

### Other pages

- **Library:** the text leads. Read, New window and Delete move behind ⋯; Import
  sits with Back up.
- **Challenge:** today's prompt is the hero.
- **Explore:** the name everywhere ("Discover" goes), with "Palindromes on
  Bluesky" as its subtitle. Cards show the palindrome, author, age and likes, and the
  pick of the day stays as the first one. Opening one shows the original post first,
  so its context is not lost.

## Confirmed choices

1. **The color legend goes** from the editor and reader. The reader's status names
   the clash and the hints cover the rest; the About page explains the colors.
2. **"All / With a palindrome" goes** from Explore, which would then list only posts
   containing a palindrome.
3. **The arc bows behind the text** when its ends are on distant lines, in the other
   half's color. This replaced "around the margin" once it was tried on long texts:
   that route looked like a long underline.

## Issues

Each is one pull request, usable on its own. Seven instead of the five first
discussed: the arc and the share images are now separate from the pages that use
them, so a problem in one does not hold up the rest.

| Issue                               | Needs |
| ----------------------------------- | ----- |
| `01` look                           |       |
| `02` editor layout                  | `01`  |
| `03` mirror arc in the editor       | `01`  |
| `04` phone finder                   | `02`  |
| `05` reader                         | `03`  |
| `06` share images                   | `01`  |
| `07` Library, Challenge and Explore | `01`  |

They are done in number order, except that `04` waits for the owner's iPhone without
holding up the others. Launch follows all seven and the rest of the
[iPhone checklist](../ios-device-pass/spec.md). Each pull request updates the steps
it changes: `02` K3 and K4, `04` K5, `05` K7, `06` S1 and S2.

## Risks

- **The arc** is new and the least certain piece. If it distracts or slows typing,
  the editor can ship without it and the reader keeps it.
- **The phone finder** failed once before (ADR-0006). Until the iPhone test passes,
  the current panel stays.
- **The font** adds a download to the first visit. If it fails to load, a system font
  takes over and nothing breaks.

## Every pull request

- Text goes into all six languages; check the longest labels at 320px.
- Phone controls stay at least 44px; axe passes; nothing relies on color alone.
- Update `docs/architecture.md`, `AGENTS.md` where it names a changed class or
  control, and the visual baselines through the workflow.

## Mockups

[`preview.html`](mockups/preview.html) is a working preview with every rule above
applied, except the arc between distant lines and its colors, which changed later
(see Confirmed choices); where it differs from an older drawing, the preview wins. The rest of
[`mockups/`](mockups/) is where each choice came from. Several hold rejected options;
the chosen ones are:

- `cursor-marks.png`: 4
- `broken-letters-3.png`: 1
- `switch-layouts.png`: A1
- `share-images.png`: 1, 2 and 4, with `fold-final.png` replacing its fold
- `reader-arcs.png`, `other-pages.png`, `finder-small-screens.png`: all
- `arc-timing.html`: B
- `finishing-moment.html`: C
- `arc-and-cursor-checks.png`: "Cursor between tinted letters"; its "Around the
  margin" was replaced (see Confirmed choices)
