# 01 Look

Status: resolved

- Name the spec's colors by role in `globals.css`; move `ui.ts`, the header and the
  cards onto them, with one style of segmented control.
- Self-host Bricolage Grotesque (the CSP allows only `font-src 'self'`), without a
  visible jump when it loads. Its license, OFL-1.1, is not on the
  `check-licenses.mjs` list: add it there and to `THIRD_PARTY_NOTICES.md`. Check
  accents in all six languages and the fallback for Greek, Cyrillic and Hangul.
- Turn kerning and ligatures off on the editor's and reader's text. In WebKit, a
  highlight moving through kerned text shifted letters by up to 6px; without
  kerning it shifted none.
- `letter-palette.ts`: inks, center blocks, cursor tints, hatching and clash blocks,
  following the spec's "Letter rules", in place of the `pm-center` brackets. Paint
  each half as a range, not a decoration per letter, so long documents stay fast.
- Name the clash in the reader's status. Remove the editor and reader legends (the
  finder keeps its own).
- Rewrite `about.body2`, which describes the old blue, purple and amber.
- `share-card-canvas.ts` reads the old palette: give it its own copy of those colors
  until `06` replaces the looks.
- "Explore" in the menu, title and About page; remove `nav.discover`.
- Update the favicon, `og.png` and `theme-color`.

Done when every page uses the new colors and type, share images look as before, and
the tests that assert palette classes (`palindromaker`, `astral-editor`, `share` and
`reader` specs, plus the unit tests) are updated with the module.
