---
status: accepted
---

# The mobile word finder is an in-flow panel, not an overlay

On phones the finder used to be a fixed bottom sheet pinned at `top-[48%]`, with `editor-page.tsx` reserving `pb-[48dvh]` so the panel could never cover the legend. On short screens the sheet's fixed chrome (search, language, match-mode, hint, legend) outgrew its own height, so the virtualized result list collapsed to 0px and no results were visible at 375px and below — and at 390px only one cramped row showed. The finder is now an ordinary block in the page flow below the editor card: the editor is never covered, the user scrolls down to reach the finder, and the result list caps itself (`max-xl:max-h-[55dvh]`, `max-xl:flex-none`) and scrolls internally. From `xl` up it is the fixed side panel docked at `top-16`. The dock originally started at `md`, but at 768–1024 the reserved panel width left the editor ~350px wide; the panel now follows the phone layout until the editor and the 25rem panel both fit. Opening an in-flow panel also scrolls it under the sticky header, so the tap has a visible result.

The same pass brought the finder's result rows to 44px at every breakpoint (`ROW_HEIGHT` 32→44, `h-8`→`h-11`) so the virtualized rows are comfortable touch targets; that is a deliberate density change to the desktop panel too, and it is why the list's minimum useful height in the e2e guard is two 44px rows.

> [ADR-0020](0020-phone-finder-sheet.md) replaces this on phones. Tablets keep the in-flow panel.
