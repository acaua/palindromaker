# 04 Phone finder

Status: ready-for-agent
Blocked by: 02

Prototype first, with the real keyboard, before polishing.

- Phones in either direction: a touch screen under 768px wide or under 500px tall.
  Tablets keep the in-flow panel.
- Size the sheet from the visual viewport: phones lay the keyboard over the page
  instead of resizing it.
- Never opens by itself on load.
- The pinned line is a picture of the line around the cursor, with inks and cursor,
  since the editor loses focus while searching. A long line scrolls to keep the
  cursor in view.
- Picking a word must not focus the editor, as it does today: that would bring the
  keyboard back for the wrong field. The sheet stays open for another word.
- Search text is at least 16px, or iOS zooms the page.
- It behaves as a dialog: focus moves in, Done, Escape and Back close it, focus
  returns to Find words, and the page behind does not scroll.
- Loading, error, no-match and paused-mirroring states fit the smallest size.
- Keep Save-Data behavior and the virtualized list; the strip must not render every
  result.

Done when at least three full rows show above the keyboard at 390×844, 375×667 and
320×568, the sideways layout works at 667×375 and 844×390, and the owner has passed
K5 on a real iPhone. Playwright has no software keyboard, so it can only stand in
with a reduced viewport height.
