---
status: accepted
---

# One library: everything is saved, a favorite is a mark

ADR-0008 and ADR-0010 split the library into drafts and saved documents. Every
document already saved itself, so "Save" meant something else: promote it out of
drafts, pin a version, and exempt it from a cap that permanently deleted the
oldest draft past 500 documents. A writer had to understand all of that to know
whether their text was safe, and one who did not could lose it without a trace.

## Decisions

- **One list.** The Library shows every document, newest first, with All
  (default), Favorites and Palindromes filters. There are no drafts.
- **The star is a favorite, and only that.** It writes no version and protects
  nothing, because nothing needs protecting. It is the same stored `starred`
  field, so existing libraries and backups load unchanged and documents saved
  before are now the favorites.
- **Nothing is deleted to make room.** The 500-document cap is gone from the
  store and the import. A document leaves only when the writer deletes it, and
  then it waits in Recently deleted. The browser's own quota is the limit; an
  index that cannot be written raises the same warning as a failed save.
- **History is a list with Restore.** Versions are kept automatically, so
  Keep version, Keep/Unkeep and Clear are gone. Recovery from an unreadable
  timeline stays.
- **⌘/Ctrl+S still answers.** It writes the text at once and pins the reading in
  the history, without touching the favorite.

This replaces the star's meaning in ADR-0010 and the cap in ADR-0008. The rest of
ADR-0010's safety net stands: pinned and palindromic versions are never
rewritten, and versions pinned by an earlier release stay pinned.

## Consequences

- A backup may hold up to 20,000 documents, still within 150M characters.
- A single version can no longer be deleted; deleting the document deletes its
  history. The version caps still bound each timeline.
