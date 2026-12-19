# 10 "That was a palindrome" restore strip

Status: ready-for-human

When the text flips from a palindrome to not, and a palindromic version is restorable, show one dismissible strip in the existing slot: “That was a palindrome — restore the 10:42 version.”

- Detect the true→false transition from a primitive `EditorFacts.isPalindrome` selector; no effect per keystroke.
- One **Restore** action (the drawer's snapshot-first guard still applies) and the ordinary **Undo**; never auto-restore.
- Only when a palindromic version exists and the current text still has letters.
- Priority below conflict recovery and the at-risk strip; six-language strings; a DOM test for the transition and dismissal.

## Comments

Implemented: `palindrome-restore-strip.tsx` in the editor strip slot, driven by the primitive `isPalindrome` true→false transition, with snapshot-first restore and dismissal. See `editor.test.tsx` and `relative-time.test.ts`.
