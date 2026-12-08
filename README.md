# Palindromaker

A tiny editor for crafting palindromes with live feedback: it highlights the
center characters, marks the gap that breaks the palindrome, and mirrors your
caret position against its matching character. The optional mirror editing
(toggle it in the card's status bar) duplicates every letter you type — and
every letter you delete — at its mirror position, keeping the text a
palindrome as you write.

Beyond the editor: the word finder inserts dictionary words straight into the
mirror; a finished palindrome can be shared as a link (the text rides in the
URL fragment) and opens in a read-only reader; and Bluesky posts can be read
for the palindrome inside them, browsed by palindrome hashtag or by account on
the Explore page, or posted straight from the share menu. The interface speaks
the same six languages as the dictionaries, and an About page explains the idea.

## Stack

- [Vite+](https://viteplus.dev/) (Vite 8 + Vitest + Oxlint + Oxfmt through the
  `vp` CLI) + [React 19](https://react.dev/) + TypeScript (strict)
- [TipTap 3](https://tiptap.dev/) (ProseMirror) with two custom extensions: a
  `Palindrome` extension that drives the highlights via ProseMirror
  decorations, and `MirrorEditing`, which reproduces each typed letter at its
  mirror position
- [TanStack Router](https://tanstack.com/router) (code-based routes),
  [TanStack Query](https://tanstack.com/query) for remote-resource lifecycle, and
  [TanStack Virtual](https://tanstack.com/virtual) for the finder's result list
- [Tailwind CSS 4](https://tailwindcss.com/)
- [GoatCounter](https://www.goatcounter.com/) for privacy-friendly analytics
- Vitest (unit, split between a node and a happy-dom environment) and Playwright
  (Chromium e2e, including axe accessibility sweeps)

## Getting started

Requires a Node the Vite+ 1.9 toolchain supports — 22.18+ on the 22.x line,
24.11+ on the 24.x line, or 26+ — and [pnpm](https://pnpm.io/) (CI runs Node 24).

```bash
pnpm install
pnpm dev
```

Open http://localhost:5173.

## Scripts

| Script               | What it does                         |
| -------------------- | ------------------------------------ |
| `pnpm dev`           | Start the dev server                 |
| `pnpm build`         | Production build to `dist/`          |
| `pnpm preview`       | Serve the production build           |
| `pnpm deploy`        | Build and deploy to Cloudflare       |
| `pnpm test`          | Unit tests (Vitest)                  |
| `pnpm test:coverage` | Unit tests with a coverage summary   |
| `pnpm test:e2e`      | Browser tests (Playwright, Chromium) |
| `pnpm check`         | Format, lint, type-check, unit tests |

## Word finder

The "find words" panel — the editor's permanent right-rail sidebar from `xl`
up, and a toggleable in-flow block below the editor at smaller sizes. Below
`xl` it starts closed on a first visit, with the choice remembered as a pref;
the status bar's "Find words" trigger toggles it, and opening the in-flow panel
scrolls it into view. From `xl` up the rail is always the finder, so there is
no empty closed state and no toggle. It
searches a dictionary of words — by prefix, suffix, or substring,
accent-insensitively — and shows each result's mirror (the reversed word). It
starts in your UI language until you choose a dictionary language — the same
choice the daily challenge uses — and can be switched to português (BR),
english, español, deutsch, français, or italiano. Dictionaries are bundled as
plain-text files in `public/dictionary/` and fetched when the panel first becomes visible
(when opened, or when the persisted-open panel is scrolled into view), or on the
first finder interaction when the browser asks sites to save data. Switching
language drops the previous dictionary; only the active one stays in memory.

| Language       | File        | Source                                                                               | Words | License             |
| -------------- | ----------- | ------------------------------------------------------------------------------------ | ----- | ------------------- |
| português (BR) | `pt-br.txt` | [IME USP `br-utf8.txt`](https://www.ime.usp.br/~pf/dicios/)                          | ~262k | GPL-2.0 (br.ispell) |
| english        | `en.txt`    | [`an-array-of-english-words`](https://github.com/words/an-array-of-english-words)    | ~275k | MIT                 |
| español        | `es.txt`    | [`an-array-of-spanish-words`](https://github.com/words/an-array-of-spanish-words)    | ~637k | MIT                 |
| deutsch        | `de.txt`    | [`an-array-of-german-words`](https://github.com/hexapode/an-array-of-german-words)   | ~117k | MIT                 |
| français       | `fr.txt`    | [`an-array-of-french-words`](https://github.com/words/an-array-of-french-words)      | ~337k | MIT                 |
| italiano       | `it.txt`    | [`an-array-of-italian-words`](https://github.com/hexapode/an-array-of-italian-words) | ~124k | MIT                 |

The word lists keep their own licenses; the app code does not have a license
file yet, so all rights are reserved by default. The pt-BR list is GPL-2.0
(br.ispell), which constrains the app license if the data ships with it — see
[ADR-0007](docs/adr/0007-pt-br-dictionary-licensing.md) for the alternatives
checked and the interim decision.

## Daily challenge

`/daily` offers one prompt a day from a hand-curated pool in each of the six
dictionary languages: write a palindrome that contains a word, starts or ends
a certain way, has a given center or length, or completes a known half. The
day's pick is deterministic from the local date and language, and the page
shows the current streak and longest run. Start writing creates a document
with the prompt attached as a slim banner above the editor; the checker tells
you when the prompt is met.

The first prompt you complete sets the day; every other language's prompt is
practice. A shared link to another prompt (`/daily?c=…`) is practice too: it
is evaluated and marked complete, but it never writes to the streak. The page
starts in your UI language until you choose a dictionary language; from then
on the prompt and the word finder share that choice. Prompt text is written in
the dictionary language while the rest of the interface follows the UI
language. Everything — prompts, streaks, documents — stays in the browser;
there is no account and no server.

## Share as image

The Share menu can render a finished palindrome as a picture: a warm-paper
card with the center and outermost mirror pair highlighted, a brand mark, and
a QR of the `/p` link when the code stays scannable. The dialog offers a 4:5
portrait or 16:9 landscape card, then Download PNG or Copy image (the copy
action appears only where the clipboard accepts images). Everything is drawn
locally on a canvas; no image leaves the browser.

## Analytics

Set your GoatCounter endpoint in a `.env.local` file (see
`.env.local.example`):

```
VITE_GOATCOUNTER_URL=https://yourcode.goatcounter.com/count
```

## Social previews

`public/og.png` is the 1200×630 preview card. Regenerate it with:

```bash
node scripts/og-image.mjs
```

Set `VITE_SITE_URL` (also in `.env.local.example`) to override the public
origin; production builds default to `https://palindromaker.acaua.dev` and emit
an absolute `<link rel="canonical">` plus `og:url` / `og:image` tags. Set the
variable only for a different origin (a staging deploy); a non-production
build without it omits the tags rather than shipping a broken URL. The
canonical is the site root: the app is one static shell, and `/explore`,
`/about` and `/p` are not separate server-rendered documents. Per-link
previews are not possible by design: a shared palindrome lives in the URL
fragment, which is never sent to a server.

## Deploy

The site deploys to [Cloudflare Workers](https://developers.cloudflare.com/workers/static-assets/)
as a static-asset Worker, with builds triggered by pushes to GitHub:

- **`main`** deploys to production at **https://palindromaker.acaua.dev**
- Any other branch gets a preview URL

`palindromaker.acaua.dev` is the canonical origin. It is configured as a
Cloudflare Worker custom domain in the dashboard (not in `wrangler.jsonc`).
Add an account-level Bulk Redirect from the `workers.dev` host to it, so old
links and the social/canonical metadata point at the custom domain.

GitHub Actions CI (`.github/workflows/ci.yml`) runs on every pull request and
on pushes to `main`: a check job (`vp check` + unit tests with coverage on
Node 24, via
`voidzero-dev/setup-vp`) followed by a Playwright e2e job. Other branches are
built by Workers Builds as previews. CI only checks — deploys belong to Workers
Builds, whose build command (`pnpm check && vp build` in `wrangler.jsonc`) runs
the unit tests too.

Dictionary files are cached in the browser for a week (then
stale-while-revalidate for a day) via a `_headers` file shipped from
`public/`.

### Manual deploy

```bash
pnpm deploy
```

Runs `pnpm check` (format, lint, type-check, unit tests), builds (`build.command`
in `wrangler.jsonc`), and uploads `dist/` — a failing check or test blocks the
deploy. A production build defaults to `https://palindromaker.acaua.dev` for
the canonical and OG tags; prefix `VITE_SITE_URL=…` only to build for a
different origin.

### Rollback

This release moves document bodies into IndexedDB. That migration is one-way:
a build from before the document model cannot read IndexedDB, so rolling the
Worker back would not show documents created or edited after this release.

Before rolling back:

1. Export a backup from `/saved` (**Back up**). It is the portable copy.
2. Do not clear site data.
3. Roll the Worker version back, not the data.

The legacy `palindromaker:doc:v1` and per-document localStorage keys remain,
so an older build still shows the pre-migration document. Documents in
IndexedDB are not deleted; redeploying this release restores access. Restore
the backup only into a build that understands the document model.

The release is tagged `documents-v1`; deploy that tag to restore access.

### CI setup (Workers Builds)

1. Cloudflare dashboard → Workers & Pages → **Create → Workers → Import a
   repository** → select `acaua/palindromaker`
2. Add these **build variables** in the Worker's build settings:

   | Variable               | Value                                                       |
   | ---------------------- | ----------------------------------------------------------- |
   | `VITE_GOATCOUNTER_URL` | `https://palindromaker.goatcounter.com/count`               |
   | `VITE_SITE_URL`        | Optional override; production defaults to the custom domain |
   | `NODE_VERSION`         | `24`                                                        |

`VITE_SITE_URL` overrides the canonical origin and the absolute OG tags; it
does not change share links, which stay relative to the host the editor is
open on (a preview shares a preview URL).

Build and deploy commands are read from `wrangler.jsonc`, so no other
configuration is needed.
