# 02 Save = pin + star, and the drawer

Status: ready-for-human

- `useVersionCapture`: add `pinCurrent()`; make capture results typed (`saved | present | failed`).
- Editor: starring pins the current text, updates version meta and drawer revision, and says "Saved — a version was kept" only when it landed. A pin failure still stars and raises the storage banner.
- Library star uses the same pure pin rule (`documents.updateVersionMeta` + append).
- `history-drawer.tsx`: "Kept" badge; normal Clear = "Clear unpinned history" (two-step); corrupt timeline keeps "Reset history (all)"; restore blocked only when the pre-restore snapshot failed.
- Six-language message keys.

## Comments

Implemented with ADR-0010; see the unit and e2e tests named in the issue.
