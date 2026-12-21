---
status: accepted
---

# Independent tabs: one document per tab, fork the losing save

ADR-0004 shared one stored document across every tab: an untouched tab adopted
another tab's save silently, and an edited tab stopped saving behind a
Load theirs / Keep mine banner. The root `/` resumed the last document, so
opening a second browser tab usually attached to the same record and made that
conflict likely. The product wants the opposite: a user keeps several tabs
open, each with its own palindrome, and opening a new tab starts a new one.

The platform sets the boundaries. Web Locks (`navigator.locks`) is Baseline
(Chrome 69 / Firefox 96 / Safari 15.4) but secure-context only, and its
`ifAvailable` check is asynchronous; requests from one execution context queue
like any other. Chrome's Page Lifecycle guide recommends releasing held Web
Locks before a page is frozen (bfcache), and `web.dev` recommends closing
IndexedDB/Web Locks during `pagehide`/`freeze` and reopening on
`pageshow`/`resume`. IndexedDB serializes overlapping `readwrite` transactions,
so the revision compare-and-write inside one transaction is genuinely atomic
across tabs. Practitioner guidance is consistent that the write-time revision
check is the authoritative boundary and that cross-tab notices are advisory
(two-mode single-editor locks and Dropbox-style "conflicted copy" forks are
established patterns).

## Decisions

- **`/` always starts a new palindrome.** The launcher no longer resumes
  `windowSession.currentDocId`, `prefs.lastDocId` or the newest library
  document. A shared `#t=` fragment still creates a document from the
  fragment and `/?from=<id>#t=…` still returns to that document; `?new=1` is an
  alias. A blank new document offers the last edited one below its card
  (`lastEditedDocument`, skipping documents live in another tab); going back is
  the user's choice, never automatic. Refresh still reopens the tab's own `/d/:id`.
- **First-run guide only** (superseded by ADR-0017: every new document starts
  blank). `seedForNewDocument`/`startNewDocument` seed the
  localized sample palindrome only while the library index is empty and no
  document is remembered (a dangling `lastDocId` counts as none); once anything
  is created or edited, `/` starts blank. Clearing the library brings the guide
  back. The library's New button shares the rule. The sample stays pending
  until its first save.
- **Header.** While a document is live, brand and Write keep pointing at that
  `/d/:id` (undo history and caret survive). Otherwise Write starts a new
  palindrome at `/` and the brand opens the Library (`/saved`), so the logo
  never creates a draft by accident. Error/empty "back" links that target `/`
  are labelled as starting to write.
- **Per-document presence (advisory).** `src/lib/tab-presence.ts` claims an
  exclusive Web Lock `palindromaker:doc:<id>` with `ifAvailable` while a tab
  shows a document's editor. The module keeps an in-tab registry (own
  re-claims share a count; a claim right after a release waits for the browser
  to finish releasing), exposes `isLiveElsewhere()` from
  `navigator.locks.query()`, releases on unmount and `pagehide`, and silently
  re-claims on `pageshow` (persisted). Where Web Locks is unavailable it is a
  no-op and the fork is the only guard. It is injected as
  `AppEnvironment.presence`.
- **Open-elsewhere card.** When a visit to `/d/:id` cannot claim the document,
  the editor is replaced by a card: **Open a copy** (a new unstarred draft of
  the latest stored reading, title plus the UI language's "(copy)" suffix,
  fresh timeline) or **Edit here anyway** (editor without a claim; a focus
  listener retries the claim silently). While the card is up, a window-focus
  check offers **Open in this tab** once the other tab lets go. The claim is
  released before a not-found or raw-download state is shown, and a bfcache
  restore whose re-claim is refused stays unclaimed so the focus retry can
  claim it later. A duplicated tab inherits a copy of `sessionStorage`, so
  pending-draft cleanup and the recovery sweep skip a document claimed by
  another live tab; journals claimed elsewhere are reported as `live` and left
  in place.
- **A losing save forks.** A session is a strict single writer: it never
  adopts another tab's text and only advances its own revision. When its
  compare-and-write returns `conflict` (another tab saved first, or another
  tab trashed the document and tombstoned the revision), the session writes
  its current text and TipTap JSON as a brand-new draft through the same
  journaled `writeStoredDocument` path (`base: null`, the copy id claimed
  first so a sweep cannot replay it mid-write), re-writes the copy if typing
  continued while it was being written, writes its index meta (title from the
  tab's title draft plus the suffix, unstarred, fresh timeline) and reports
  the id through `onForked`. The page moves the tab there with a replace
  navigation that preserves `?challenge=`, compare-and-clears the pending
  pointers, repoints the challenge attempt, and shows the new document a
  one-time notice strip. The other tab's record is untouched. If the fork
  write fails, the existing save-error path warns and the next save — or
  hiding or unloading the page, since a failed fork leaves no pending save
  timer — retries it.
- **Library delete warns for a live document.** Clicking Delete on a document
  claimed in another tab shows an inline "delete anyway?" confirmation; if
  confirmed the trash flow proceeds and the live tab forks on its next save.
- **Removed:** cross-tab content auto-adopt and the storage-event listener on
  the document session, the conflict banner, conflict recovery copies
  (`src/lib/conflict-recovery.ts`, `palindromaker:conflict:*`; the literal
  prefix is still swept on library reset), and their message keys. ADR-0004 is
  superseded.
- **Kept:** the live library refresh through the `palindromaker:docs:v1`
  storage event, the shared metadata index (title, star, preview, version
  counts), shared preferences, per-window `sessionStorage`, and the revision
  compare-and-write inside one IndexedDB transaction.

## Consequences

- The common way to open a second tab (`/`) never collides with anything;
  collisions only come from duplicating a tab or opening a live `/d/:id` link.
- Two tabs that choose "Edit here anyway" can diverge silently until one
  saves; the losing tab's work then lands as a titled draft copy with a
  notice, instead of overwriting or freezing.
- Presence is advisory and absent on plain-HTTP origins; the revision compare
  still prevents an overwrite there.
- The shared metadata index remains a whole-JSON read-modify-write without a
  compare-and-write (pre-existing), so two tabs committing index writes in the
  same instant could still drop one metadata update.
