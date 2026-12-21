# Palindromaker

A single-page editor for crafting palindromes: the text reads the same both ways once non-letters are ignored, and the tool highlights the paired letters, the center, and what breaks the reading.

## Language

### The reading

**Palindrome**:
A text whose sequence of letters reads the same forwards and backwards. Case and accents are ignored (é reads as e), and non-letters — spaces, punctuation, digits, block separators — take no part.

**Letter space**:
The letters of a text in reading order, with everything else dropped: the sequence a palindrome is judged in and the axis mirroring counts along.

**Normalization**:
How a character is reduced to its reading: case and combining marks fall away. Two characters read the same when they normalize alike.

**Center**:
The innermost matching letters: a pair, or a single letter when it is its own mirror. Absent when no letters matched.

**Gap**:
The inclusive span the reading left unpaired: from the outermost two letters that disagree inward. Absent while the text reads the same both ways.

**Letters left**:
The fewest letters that would complete an unfinished text. Not the size of the Gap, which spans everything after the first disagreement.
_Avoid_: errors, missing letters

**Raw text**:
The document's original characters, kept exactly as written and normalized in no way, with block boundaries reading as a single newline. The form the text is shared or posted in.

**Document analysis**:
The document as the checker sees it: the letters in reading order, its raw text, and the reading's verdict.

### Mirroring

**Mirror**:
For a letter, the letter at the symmetric point in letter space: its partner. A letter can be its own mirror — the center of an odd reading — and a letter the reading failed to pair has none.
_Avoid_: reflection, twin

**Caret mirror**:
The letter at the caret and its mirror, highlighted together while the caret rests on one. Shown, not typed; absent when the caret's letter has no mirror.
_Avoid_: cursor mirror, caret highlight

**Mirror editing**:
Typing or deleting as though the text is always a palindrome: a letter is duplicated, or removed, together with its mirror. Only meaningful while the text already reads the same both ways.
_Avoid_: mirror typing, mirror mode, mirror toggle, or "mirror" alone for the toggle.

**Writing mode**:
The writer's choice at the top of the card, remembered across visits: **Mirror as I type** (mirror editing on, the default) or **Write freely** (off).

**Highlight cue**:
The non-colour part of a letter's role styling, so colour never carries the meaning alone: the center keeps its brackets, the gap has a wavy red underline (a dashed amber one in the editor, where it is unfinished rather than broken), the pivot a solid purple underline and the mirror a dotted purple underline. The legend shows sample letters with the same cues.

**Mirror word**:
A word spelled with its letters reversed — its mirror at the word scale. A word that reverses to itself is its own mirror.

**Word insert mode**:
What a word-finder click will do, shown to the user before the click: **mirrored** (the word and its mirror), **caret** (the word alone, mirror editing off), or **paused** (the word alone, mirror editing on but waiting for the text to read the same both ways).
_Avoid_: waiting, "not at all" — a word is never withheld.

**Word insert**:
Putting a whole word into the document the way mirror editing puts in one letter: the word at the caret and its mirror at the symmetric point in letter space. Nothing is ever deleted, and the word is never withheld: even a paused or caret click inserts the word alone.

### The editor

**Session**:
A document while it is open in the editor, with the lifecycle that keeps it durable: debounced body and title saves, the star's pinned version, version capture, keeping a version before replacing the reading, and the fork into a copy when another tab saved the same document first.

**Session seed**:
What a session opens with: its initial content, the record revision, the remembered mirror-editing and finder states, and the star.

**Preferences**:
The choices remembered across visits — dictionary language, UI language, mirror editing, finder open — kept apart from the document itself.

**EditorFacts**:
The single derived answer to "how does the editor read right now": the raw text, whether there are letters, whether it is a palindrome, whether mirror editing is on, whether it is over the share length limit, and whether it may be shared — which needs all of: letters, a palindrome, and within the limit.

**Tab presence**:
Which live tab claims a document while its editor is open, held as an advisory browser lock per document; absent where the browser has no locks. A second tab opening the same document sees the open-elsewhere card instead of the editor.
_Avoid_: lockfile, owner

**Open-elsewhere card**:
The panel shown instead of the editor when another live tab already holds the document: **Open a copy**, **Edit here anyway**, or (once the other tab lets go) **Open in this tab**.

**Fork**:
A save that loses the Revision race writes this tab's text as a new unstarred draft (the source title plus "(copy)") and moves the tab there; the other tab's record is untouched, and the new document shows a one-time notice.
_Avoid_: conflict, merge

**Sample**:
The example palindrome a blank new document offers below the card, loaded only when asked for. One per UI language.

### Documents

**Document**:
One local text being written, with its own version history. It joins the library as a draft once it has letters; the editor always edits one document.
_Avoid_: palindrome, note

**Revision**:
The compare-and-write token carried by a stored document. Two tabs cannot save the same base revision; the save that loses forks into a copy instead of overwriting. It is not a timeline **Version**.
_Avoid_: version (for the concurrency token)

**Stored document**:
The content backend's record for a document: its current text, TipTap JSON and revision. Schema v2; a pre-v2 record is not read.

**Stored write**:
The one sequence that makes a reading durable: write the journal, compare-and-write the record's Revision, announce the new Revision to the other tabs, clear the journal. Recovery replays the same sequence, guarded by the record's Revision, so an interrupted save is either finished or dropped — never written over newer text.
_Avoid_: autosave (that is the debounce, not the sequence), sync

**Draft**:
A document that is autosaved in this browser but not yet in the saved collection. Drafts are what the cap cleans up; they appear in the Drafts view.
_Avoid_: unsaved (the draft is saved locally, just not promoted), temporary

**Version**:
A stable snapshot of a document's reading, kept in its timeline. Versions are full text and capped; restoring one appends the current text first. A **kept** version is pinned: automatic capture never rewrites it and pruning never drops it. Saving a document keeps its current reading.
_Avoid_: snapshot, revision (for the timeline unit)

**Kept version**:
A pinned version, written when the document was saved. Exempt from coalescing and from the ordinary caps (up to the pin budget), and still present after the document is moved back to drafts.
_Avoid_: starred version (the star is the document's state, not the version's)

**Recently deleted**:
A deleted document whose content and timeline are kept for thirty days, behind a small pointer instead of the library index. Restoring puts it back in the library without rewriting its text; deleting permanently purges it.
_Avoid_: trash can (it is a recovery window, not a second library)

**Library**:
The `/saved` page listing the saved collection and its drafts, with Saved (the default) / Drafts / Palindromes views. The star toggles whether a document is saved; saved documents are never pruned.
_Avoid_: archive, shelf, collection

**Saved**:
A document the user promoted from drafts with the star; it is never pruned and appears in the default Saved view. The star again removes it back to drafts.
_Avoid_: favorite, pinned, kept

**Backup file**:
The versioned JSON that carries every document and its versions out of the browser; the only durable copy.
_Avoid_: export, sync

**Current document**:
The document `/d/:id` edits.

**Window session**:
The per-window pointers kept in `sessionStorage`: the current document this window is editing and the pending document it created. `/` always starts a new palindrome, and a blank one offers to continue the document edited last; cleaning up a pending draft never touches another window's draft or one live in another tab (a duplicated tab inherits a copy of the pointers). Preferences stay shared.

**Share card**:
The picture the Share menu renders from a finished palindrome: its text with the center and outermost mirror pair highlighted, a brand mark, an optional QR code linking to the `/p` link, and a clear non-colour cue for each highlighted role. The QR code is opt-in and off by default.

**Share card look**:
One of the visual styles a **Share card** can be painted in — **Paper** (the default, matching the app palette), **Violet**, **Editorial** or **Ink** — each with its own typography, background and highlight rendering.

### Word finder

**Dictionary language**:
One of the six word lists the finder searches, pt-br included.

**UI language**:
One of the six languages the interface is written in; its "pt" code covers the pt-br dictionary.

**Mirror match**:
A dictionary word whose mirror is also a word (a pair), or is itself (a palindrome word).

### Daily challenge

**Challenge**:
A prompt for one day's writing: a palindrome that also contains a word, starts or ends a certain way, has a given center or length, or completes a known half. Every challenge is a palindrome first; the kind adds one rule.
_Avoid_: task, puzzle (a puzzle implies a solver; the challenge is still written by hand)

**Challenge pool**:
The curated prompts for one dictionary language, written in that language. Prompts are hand-picked, never generated from the word lists, and the day's pick is deterministic from the local date and the language, and a prompt returns only after the whole pool has been shown.
_Avoid_: generator, wordlist

**Challenge language**:
The dictionary language whose pool supplies the prompt; it is also the language the prompt is written in. The rest of the interface follows the UI language. Until the user makes a dictionary choice, the prompt and the finder start from the UI language; starting a linked challenge switches the dictionary language to its own.

**Today's challenge**:
The prompt the pool selects for the local day; the first one completed that day is the one that extends the streak.

**Practice challenge**:
A linked prompt that is not today's, or any prompt other than the one that completed today's streak. It is evaluated and shown as complete, but never changes the streak and never claims "completed today".
_Avoid_: replay, old challenge

**Challenge attempt**:
The day-scoped pointer from a started **Challenge** to the **Document** it opened (`palindromaker:challenge-attempt:v1`, keyed by challenge id so several prompts or languages can be tried the same day). While that document is indexed or is this window's (or the browser's) pending draft, the daily page offers **Continue writing**; a stale pointer falls back to **Start writing**, and a completed prompt keeps **Write it again**.

**Streak**:
The run of consecutive local days on which a challenge was completed; the day remembers which prompt earned it, so another language's prompt that day is practice. The longest run is kept separately. The current run stays alive through the next day and resets after a whole day is missed. Local to this browser, like the documents.
_Avoid_: score, points, leaderboard
