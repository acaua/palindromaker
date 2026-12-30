# iOS device pass (alpha gate)

Status: ready-for-human

## Why

The automated suite runs iOS through Playwright's emulated WebKit (iPhone 15
profile), not a physical device. Three behaviours that matter before inviting
testers cannot be trusted from emulation (README "Browser testing and the alpha
gate"):

- the iOS **software keyboard** (focus, viewport, touch targets, scrolling);
- **downloading and importing a backup file** through the Files app;
- **copying the share image** to the system clipboard (and downloading it).

The rest of the gate is automated: `pnpm test:e2e` runs Chromium, Firefox,
WebKit and an iPhone 15 profile with axe sweeps. This pass exists to close the
real-device gap, not to repeat the suite.

## Setup

Record the environment first:

- Device / model:
- iOS version:
- Browser (Safari; optionally Chrome on iOS):
- Tester:
- Date:
- App URL and commit (`WORKERS_CI_COMMIT_SHA` or `git rev-parse --short HEAD`):

**Use a deployed HTTPS URL** — production `https://palindromaker.acaua.dev` or a
preview URL from the branch. A LAN preview (`http://192.168.x.x:5173`) is not a
secure context: the clipboard APIs and Web Locks presence are absent there, so
the results will not reflect the deployed app. Start from a fresh Safari tab
with no existing site data (Settings → Apps → Safari → Advanced → Website Data, or a private tab), and keep an external hardware keyboard disconnected.

## Checks

Mark each `pass`, `fail`, or `n/a`, and note the actual result.

### 1. Editor and the software keyboard

| ID  | Steps                                                                                                                                                                  | Expected                                                                                                                                                                                                                                                                                                                                                                                                    |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| K1  | Open `/` (or a new document from Library). Do not tap the editor.                                                                                                      | The editor does not take focus and the keyboard does not open on load. The page is blank; **try an example** on the first line loads a highlighted palindrome.                                                                                                                                                                                                                                              |
| K2  | Tap the editor; type a few letters with the software keyboard.                                                                                                         | The caret is where you tapped, the keyboard opens, and the text and the highlighted center/gap update as you type. The caret and the last line stay visible above the keyboard.                                                                                                                                                                                                                             |
| K3  | With the **Mirror as I type** switch on (beside the title, the default), type a letter at the ends and in the middle. Press backspace and the delete key a few times.  | The text stays a palindrome and both halves change together. The first letter moves nothing. Tapping the switch keeps the keyboard open and the caret in place. After a short pause a curve joins the word at the caret to its mirrored letters; it hides while you type and never gets in the way of a tap or a selection. On a long text it passes behind the lines in between without touching a letter. |
| K4  | Dismiss the keyboard by scrolling/tapping outside; inspect the status bar.                                                                                             | The mirror switch and all footer controls (Undo, More, Share, Find words, and the rows inside More) are at least 44px tall and tappable without zooming. Nothing overlaps the home indicator.                                                                                                                                                                                                               |
| K5  | Toggle **Find words** below the editor (under `xl` width). Tap an example search ("Try: …"), then type a prefix in the search field; scroll the results; tap a result. | The keyboard does not cover the search field or hide the panel; the results list scrolls; tapping a result inserts the word, closes/keeps the keyboard sensibly, and returns focus to the editor.                                                                                                                                                                                                           |
| K6  | Open Share (status bar) → **Copy link** and **Copy text**; paste each into Notes or Safari's address field. Copy the text from the reader (`/p#t=…`) and paste.        | The clipboard contains the exact link/text, line breaks included; the transient "Copied!" feedback is visible. This is the plain-text clipboard, a prerequisite for item 3.                                                                                                                                                                                                                                 |
| K7  | Open two shared reader links (`/p#t=…`) on the phone, one short and one of several lines. Tap a paired letter, swipe left/right, and try selecting text.               | Each opens on "Pair 1" with the first word joined to its mirror by an arc, and does not scroll. A tap or a swipe moves the tints and the arc together; between distant lines the arc passes behind the text, clear of every letter. Selecting text works and does not step. No horizontal page overflow.                                                                                                    |
| K8  | Open a document, then open the same document URL in a second tab (if the tab UI makes that possible).                                                                  | Either the open-elsewhere card appears (Web Locks present) offering copy/edit, or — where Web Locks is unavailable — the second tab edits normally and a lost save race forks to a "(copy)" document with a notice. No overwrite. Mark `n/a` if the device's browser cannot open a second tab.                                                                                                              |

### 2. Backup download and import through Files

| ID  | Steps                                                                                                                                | Expected                                                                                                                                                                           |
| --- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1  | Library (`/saved`) → **Back up** (download) in the backup card. Choose a location in Files (e.g. On My iPhone → Downloads) and save. | The backup file downloads and saves; Safari asks where or confirms the download. The file appears in Files. The card's last-backup line updates.                                   |
| B2  | Library (`/saved`) → **Import** in the backup card → choose the file saved in B1 with the **Backup file** picker → tap **Import**.   | The picker opens; after choosing, the import completes with a summary (documents added/updated/skipped). Nothing is duplicated or lost. Closing the dialog returns focus sensibly. |
| B3  | Delete one document from the Library (**⋯** on its card → **Delete**), then import the same backup again.                            | The deleted document is restored (newer content wins, stars and titles preserved as described in the import rules).                                                                |
| B4  | Import an invalid file (e.g. a text file or screenshot) and a valid backup's contents pasted into the text box.                      | Invalid file shows "That isn't a Palindromaker backup." and changes nothing. Pasting the backup JSON imports it. The dialog stays usable with the keyboard up.                     |
| B5  | With the dialog open, tap into the paste box; dismiss the keyboard with the down arrow; close the dialog.                            | The dialog content scrolls and remains reachable above the keyboard; closing removes the dialog and returns focus to the Import trigger.                                           |

### 3. Share image: copy and download

| ID  | Steps                                                                                                                                                                                                                  | Expected                                                                                                                                                                                                                                                                                                                              |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1  | Open a finished palindrome; Share → **Create image**. Inspect the dialog on the phone.                                                                                                                                 | It opens on **The fold**, portrait 4:5, in the app's own typeface: violet above, green below, with the center word (or the gap between the center words) on the fold. The modal fits the viewport, controls are tappable at 44px, the preview is sharp, and closing returns focus to the trigger. The page behind does not scroll.    |
| S2  | Switch look (The fold/Poster/Arcs) and shape (Portrait/Landscape) with a short palindrome and with one of several lines; try each pair of colors; tick **Add QR code** for a short one and scan it with another phone. | The preview updates each time and no word is broken. Arcs is there for the short text and missing for the long one. The QR option is off on open; the code sits on a white square, touches no text and opens the palindrome. A long palindrome explains that the link is too long for a QR code instead of drawing an unreadable one. |
| S3  | Tap **Copy image** (only shown where the clipboard accepts images). Paste into Notes, Messages, or Photos.                                                                                                             | The image pastes. If the clipboard refuses the write, the "Couldn't copy the image. Download it instead." message appears rather than failing silently.                                                                                                                                                                               |
| S4  | Tap **Download PNG**. Save to Photos/Files, then open it.                                                                                                                                                              | The PNG downloads at the chosen shape and opens from Photos/Files; the center blocks and the Palindromaker name are visible.                                                                                                                                                                                                          |
| S5  | Close the dialog with **Close** (and, with a hardware keyboard attached, Escape); reopen.                                                                                                                              | Focus returns to the Share trigger; the dialog reopens with the prior look/shape intact for the session.                                                                                                                                                                                                                              |

### 4. Optional smoke on the same device

- `/daily`: start today's prompt, confirm the banner appears, complete a short palindrome, see the completion state; reload and confirm streak persisted.
- `/explore`: results load or the offline/Save-Data state explains itself; no horizontal scroll. Tapping a card opens the original post, with its palindrome below; tapping the @name opens the account instead.
- `/saved`: search (the page does not zoom on focus), star/unstar, open **⋯** on the first and last cards (the menu stays on screen), Read, delete + undo/Recently deleted, and restore. Tapping anywhere else on a card opens the document.
- Alpha polish (PR #76): `/saved` opens on All, newest first; the
  challenge's language picker sits under the prompt, beside the streak.

## Reporting

For every `fail`, attach a screen recording or screenshot, the exact steps,
the URL, and — if available in Safari's Web Inspector — the console error.
File findings as `.scratch/ios-device-pass/issues/NN-<slug>.md` with
`Status: needs-triage`; once all checks pass (or every failure is triaged),
change this spec's `Status:` to `resolved`, update the README "alpha gate"
paragraph to record the device/iOS version that passed, and close the gate.
