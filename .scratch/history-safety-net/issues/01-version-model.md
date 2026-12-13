# 01 Version model

Status: ready-for-human

`src/lib/versions.ts`

- Add `pinned?: boolean` and `palindromic?: boolean` to `Version`; parse tolerantly, deriving `palindromic` when absent.
- `appendVersion` returns a typed reason: `appended | duplicate | too_long | too_short | failed` (or `kind` plus `reason`).
- Pins bypass `MIN_VERSION_LETTERS` but not `MAX_VERSION_TEXT`.
- Never coalesce a pinned or palindromic entry.
- Pin ceiling: `MAX_PINNED = 50`, `MAX_PINNED_BYTES = 1_000_000`; release the oldest pin beyond either.
- Prune unpinned non-palindromes first, then unpinned palindromes; never drop a pin for the normal caps.
- `mergeVersions` ORs `pinned`/`palindromic` on duplicate `at|text`.

Tests: short palindrome pin, typed reasons, coalescing mirror case, prune preference, pin ceiling, merge OR, parse/backup round-trip.

## Comments

Implemented with ADR-0010; see the unit and e2e tests named in the issue.
