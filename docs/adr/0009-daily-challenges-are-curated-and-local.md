---
status: accepted
---

# Daily challenges are curated, local and deterministic

A daily prompt gives the editor a reason to return without adding a backend. The prompt is chosen from a hand-curated pool, the streak lives in this browser, and completing a shared prompt outside today's pick is practice rather than score.

- **One pool per dictionary language** (`src/lib/challenges/`), written in the language being practised; the surrounding interface still follows the UI language. The daily page's language selector writes the same `lang` pref the word finder uses, so the prompt and the dictionary agree. Until the user makes a dictionary choice (`prefs.langChosen`), both the daily prompt and the finder start from the UI language (`language-pair.ts`); the first explicit choice wins and is remembered.
- **Selection is deterministic**: FNV-1a of the local calendar day and language, modulo the pool size. There is no server and no per-user state. `local-day.ts` owns the key so the challenge and the Bluesky daily pick cannot disagree about midnight, and `previousDayKey` uses noon so daylight saving cannot skip a date.
- **Every challenge is a palindrome first**; its kind adds one rule: `contains`, `starts`, `ends`, `center` (a lone letter or the exact pair), `length`, or `complete` (the first half of a known palindrome, which seeds the document). Evaluation is a pure function over letter space, so it is accent- and case-insensitive and does not load a dictionary.
- **Curated, never generated.** Raw word lists contain proper nouns and slurs; a blocklist over 600k words cannot make a prompt safe or good. The pool is a reviewed content asset, ~10 prompts per language. A prompt must be feasible and a `complete` seed must not already be a palindrome; the pool tests pin both.
- **The streak is local and honest about it.** `palindromaker:challenge:v1` stores completed local days, the longest run, and the id of the prompt that earned the most recent day. One completion per day: the first prompt to finish today wins, and every other language's prompt — including one opened from a `?c=` link — is practice that never writes or claims "completed today". The run stays alive through the next day (so the page can show yesterday's streak before today's attempt) and resets once a whole day is missed. A blocked store still completes the challenge in the session but cannot persist the streak. There is no anti-cheat claim: the clock and the storage belong to the user.
- **No hints or solvers ship with it.** The editor's existing checker and gap highlight are the help. A one-click fix would make the streak hollow and the shared text less the writer's; gap repair was deliberately dropped from this feature.
- **The editor's only new UI is a banner** above the card, shown only while `?challenge=<id>` is on a document. It reads the status from a primitive `useEditorState` selector, so keystrokes that do not change the answer do not re-render the panel, and records today's completion once with a ref guard (StrictMode included).

Consequences: adding a language means writing a pool, not just adding UI strings; the streak does not travel between devices (the backup file remains the durable copy); and shared challenge links are practice unless they name today's prompt. The challenge page never fetches a dictionary, so it opens cheaply and works offline.
