---
status: accepted
---

# Documents hold their own version history; the backup is a file

The editor used to keep one working document (ADR-0001) and had no way to retain more than one palindrome. A flat shelf of auto-captured snapshots was prototyped and rejected before shipping: it turned one evolving text into near-duplicate items and kept a detached global history. The model is now documents with per-document timelines:

- `palindromaker:docs:v1` is a small localStorage index (title, preview, palindrome flag, counts, last backup) so the library renders synchronously.
- IndexedDB (`palindromaker:contents`, stores `docs` and `versions`) holds each document's current text + TipTap JSON and its timeline. The old `palindromaker:doc:<id>:v1` / `palindromaker:versions:<id>:v1` keys remain a legacy read path; the first read copies a document into IndexedDB.
- A timeline keeps up to 30 full-text versions, each up to 100k characters, with a 200k total per document, newest kept.

A document is created on the first edit — the home launcher creates a pending one, and it joins the library as a **draft** once it has letters. `/d/:id` edits a document, `/` resumes or creates one, and `/saved` lists the library. Versions are recorded after five seconds of stillness, on a share, on leaving the editor, on a wholesale replacement (the text being replaced), and from **Save version**; restoring one appends the current text first. The star is the collection toggle: **Save** promotes a draft into the saved collection, a second click returns it to drafts, and saved documents are never pruned. The library has Saved (the default), Drafts, and Palindromes views; the Palindromes view is the automatic collection the old shelf was trying to be — per document, with the earlier readings still in its timeline. Reading a saved document carries its id through `/p?from=…`, so **Edit this** returns to that document instead of creating a duplicate from the share fragment.

Everything is browser-local: no account, no server, no sync. The caps (500 documents, 30 versions / 100k characters each / 200k per document) are product decisions, not storage limits. The index, content and journal are per-origin; clearing site data erases them.

Because the content writes are asynchronous, a save first writes a synchronous localStorage journal (the document id, text/doc, and the revision the save started from and would write). A page that goes away mid-write leaves the journal; the next launcher or document load finishes the write and clears it, unless another tab has advanced the revision in the meantime. IndexedDB has no storage events, so a tiny per-document revision key is written after each content save; other tabs watch that key for adoption/conflict. Imports and restores write their documents in one IndexedDB transaction (the localStorage fallback rolls back), and the journal is removed by the library reset along with every content and revision key.

- **The backup is the only durable copy.** `palindromaker-documents` v1 carries every document with its text and versions; JSON download, clipboard copy, import from a file or pasted text (the file cap is 50 MB). Merge by normalized current text (newer `updatedAt` wins, stars OR, custom titles preserved, versions by timestamp + text), after validating and size-checking; write through one rollback transaction. A document whose key cannot be read is left out and reported, and a partial backup does not mark the library as backed up. Backup and import read the content store, so they are asynchronous; the library renders a page of 50 rows at a time.
- **Migration** on first launch wraps the live `palindromaker:doc:v1` into a starred document — the legacy key stays as a rollback path — and converts any unshipped snapshot-archive items into documents with one version each. The presence of the index marks the migration done.
- **A corrupt index is never overwritten** except by an explicit reset; the page offers the raw value first. The reset clears the per-document and version keys by prefix, because a corrupt index can no longer name them.
- The index is a shared mutable key, so two tabs can race on metadata: writers re-read immediately before writing and last-write-wins is accepted. Document content lives in per-document keys, so content is never at risk.

The costs: no cross-device sync, no cloud recovery, and a metadata index that is best-effort across tabs. A logged-in sync later can replace the storage binding without touching the codec or the UI.
