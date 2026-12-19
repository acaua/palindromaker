# 09 Per-row Keep

Status: ready-for-human

Let a history row be pinned/unpinned directly, so a reading can be kept without unstarring and re-starring the document.

- `versions` gains a `pin(id, versionId, pinned)` operation, serialized per document like `append`, re-applying the pin budget (`MAX_PINNED` / `MAX_PINNED_BYTES`).
- The row shows **Keep** / **Unkeep** next to Restore; the existing amber **Kept** badge stays the state.
- Saving still pins automatically; the row control is the escape valve for a reading the star never saw.
- Six-language strings; a DOM test for pin, unpin, budget release and the metadata count.

## Comments

Implemented: `versions.pin` and the history drawer Keep/Unkeep control (pin budget re-applied; a pin released at the cap is reported). See `versions.test.ts` and `history-drawer.test.tsx`.
