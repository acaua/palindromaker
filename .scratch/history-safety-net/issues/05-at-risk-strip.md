# 05 At-risk strip

Status: ready-for-human

- One conditional strip above the card when storage is blocked or a save failed, with **Copy my text** (`clipboard.ts`, never throws).
- The autosave hint stops claiming autosave when persistence is unavailable.
- Conflicts take priority over the storage message in the same slot.

## Comments

Implemented with ADR-0010; see the unit and e2e tests named in the issue.
