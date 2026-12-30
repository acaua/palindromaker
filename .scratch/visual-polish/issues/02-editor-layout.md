# 02 Editor layout

Status: ready-for-agent
Blocked by: 01

- Title and switch in one row; the switch is a real `role="switch"` that keeps the
  editor's focus and caret.
- Blank page as in the spec. The writing line comes first and the tagline and
  example sit below it, so the first letter moves nothing. `document-page.tsx` shows
  the same layout while loading.
- Keep what the mockups leave out: the offer to continue the last document, the
  challenge banner, the one-time "version saved" note, and the storage and copy
  warnings above the sheet.
- Restore offer in the footer, replacing `palindrome-restore-strip.tsx`. A failed
  restore still explains itself, and a Sample is still never offered back.
- Closable desktop finder with its own preference, open by default. The existing
  `finderOpen` preference keeps meaning the small-screen panel, closed by default.
  Find words is hidden at `xl` today; show it there while the finder is closed, or
  there is no way to reopen it.
- Finishing moment: fires once per completion, not on load, undo or restore. While a
  challenge is attached the footer's Share is the one that lights up, and the
  banner's own Share goes.
- `writeFreely` in `e2e/helpers.ts` drives the old mode buttons; move it to the
  switch.

Done when typing, IME input and undo behave as before, and nothing above or inside
the sheet moves the text on the first letter, when mirroring pauses, or when the
restore offer appears.
