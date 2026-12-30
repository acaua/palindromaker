---
status: accepted
---

# On phones the word finder is a sheet under the current line

[ADR-0006](0006-mobile-finder-in-flow-panel.md) put the finder in the page flow because an earlier sheet's controls squeezed its results to nothing. In flow, though, opening it pushes the text off screen, so writers insert words into a line they cannot see. On phones it is a sheet again, with the current line pinned above it and one row of controls, and it must show at least three full rows with the keyboard open.

## Considered options

- **A strip of words above the keyboard.** It keeps the whole text visible but shows about four of what can be hundreds of results. It is used only when a phone is on its side, where a list does not fit.
- **A full-screen search.** It hides the line being written, which is the problem being solved.

## Consequences

- The sheet follows the visual viewport, since iOS lays the keyboard over the page. Emulators have no software keyboard, so this needs a check on a real iPhone.
- Tablets keep the in-flow panel and desktops the side panel, which can now be closed.
