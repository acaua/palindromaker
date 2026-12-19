# 09 Per-row Keep

Status: ready-for-agent

Let a history row be pinned/unpinned directly, so a reading can be kept without unstarring and re-starring the document.

- `versions` gains a `pin(id, versionId, pinned)` operation, serialized per document like `append`, re-applying the pin budget (`MAX_PINNED` / `MAX_PINNED_BYTES`).
- The row shows **Keep** / **Unkeep** next to Restore; the existing amber **Kept** badge stays the state.
- Saving still pins automatically; the row control is the escape valve for a reading the star never saw.
- Six-language strings; a DOM test for pin, unpin, budget release and the metadata count.
