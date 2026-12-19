# 12 Raw export for schema-invalid documents

Status: ready-for-human

A stored document that parses but fails the editor schema currently opens as “Document not found” even though its text is still in the content backend.

- Add a safe raw read that does not parse the content into the editor, and offer **Download JSON** from the not-found state when content exists.
- Never overwrite the raw value on read; keep this separate from the corrupt-index reset/export path.
- Test a stored document with an unknown node and one with unreadable JSON.
- Update the not-found copy and AGENTS.md once the raw path exists.

## Comments

Implemented: `readRawDocument` and the not-found state’s Download JSON button for schema-invalid or unreadable records, read-only. See `persistence.test.ts` and `document-page.test.tsx`.
