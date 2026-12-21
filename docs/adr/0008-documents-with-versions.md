---
status: accepted
---

# Documents hold their own version history; the backup is a file

> Amended by [ADR-0018](0018-one-library.md): the 500-document cap and the drafts/saved split are gone.

> Amended by [ADR-0012](0012-stored-document-revisions.md): the stored record
> is now schema v2 with a `revision`, saves compare-and-write it, and the
> legacy migration/rollback path is removed. This ADR keeps the document model
> and timeline decisions.

The editor used to keep one working document (ADR-0001) and had no way to retain more than one palindrome. A flat shelf of auto-captured snapshots was prototyped and rejected before shipping: it turned one evolving text into near-duplicate items and kept a detached global history. The model is now documents with per-document timelines:

- `palindromaker:docs:v1` is a small localStorage index (title, preview, palindrome flag, counts, last backup) so the library renders synchronously.
- IndexedDB (`palindromaker:contents`, stores `docs` and `versions`) holds each document's current text + TipTap JSON and its timeline. The per-document localStorage keys are the fallback when IndexedDB is unavailable; there is no legacy single-document migration.
- A timeline keeps up to 30 full-text versions, each up to 100k characters, with a 200k total per document, newest kept. Consecutive automatic captures in one writing session coalesce into the newest auto version (10-minute window); manual, share and boundary versions end the run, so a long session does not keep one auto version per pause. The history row previews the changed middle against the next newer version or the current text.

A document is created on the first edit — the home launcher creates a pending one, and it joins the library as a **draft** once it has letters. `/d/:id` edits a document, `/` resumes or creates one, and `/saved` lists the library. Versions are recorded after five seconds of stillness, on a share, on leaving the editor, on a wholesale replacement (the text being replaced), and from **Save version**; restoring one appends the current text first. The star is the collection toggle: **Save** promotes a draft into the saved collection, a second click returns it to drafts, and saved documents are never pruned. The library has Saved (the default), Drafts, and Palindromes views; its search reads the full text through the content backend after a short debounce (the index only carries a 120-character preview), and its Read opens the local document by id so the share-length cap applies only to shared links; the Palindromes view is the automatic collection the old shelf was trying to be — per document, with the earlier readings still in its timeline. Reading a saved document carries its id through `/p?from=…`, so **Edit this** returns to that document instead of creating a duplicate from the share fragment.

Everything is browser-local: no account, no server, no sync. The caps (500 documents, 30 versions / 100k characters each / 200k per document) are product decisions, not storage limits. The index, content and journal are per-origin; clearing site data erases them.

Because the content writes are asynchronous, a save first writes a synchronous per-document localStorage journal (the document id, text/doc, and the revision the save started from and would write). A page that goes away mid-write leaves the journal; the next launcher or document load finishes the write through the record's compare-and-write, updates the metadata index, sets the revision key and clears it, unless another tab has advanced the record revision in the meantime. One key per document means two tabs editing different documents do not overwrite each other's recovery. IndexedDB has no storage events, so a tiny per-document revision key is written after each content save; other tabs watch that key for adoption/conflict. Imports and restores write their documents in one IndexedDB transaction (the localStorage fallback rolls back), and the library reset removes the journals along with every content and revision key.

- **The backup is the only durable copy.** `palindromaker-documents` v1 carries every document with its text and versions; JSON download, clipboard copy, import from a file or pasted text (the file cap is 150 MB). Merge by normalized current text (newer `updatedAt` wins, stars OR, custom titles preserved, versions by timestamp + text), after validating and size-checking; write through one rollback transaction. A document whose key cannot be read is left out and reported, and a partial backup does not mark the library as backed up. Backup and import read the content store, so they are asynchronous; the library renders a page of 50 rows at a time. The import guard (2000 documents / 150M chars) covers the app's own library, while Copy is disabled above 5M and an over-guard file is reported instead of offered.
- **A corrupt index is never overwritten** except by an explicit reset; the page offers the raw value first. The reset clears the per-document and version keys by prefix, because a corrupt index can no longer name them.
- The index is a shared mutable key, so two tabs can race on metadata: writers re-read immediately before writing and last-write-wins is accepted. Document content lives in per-document records with a revision, so content is protected by compare-and-write.

The costs: no cross-device sync, no cloud recovery, and a metadata index that is best-effort across tabs. A logged-in sync later can replace the storage binding without touching the codec or the UI.
