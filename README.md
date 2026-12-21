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
- [GoatCounter](https://www.goatcounter.com/) for privacy-friendly analytics,
  and [Sentry](https://sentry.io/) (EU) for scrubbed browser error reports;
  source maps upload from the production build.
- Vitest (unit, split between a node and a happy-dom environment) and Playwright
  (Chromium full suite plus Firefox/WebKit/mobile-Safari smoke, including axe
  accessibility sweeps)

## Getting started

Requires a Node the Vite+ 1.9 toolchain supports — 22.18+ on the 22.x line,
24.11+ on the 24.x line, or 26+ — and [pnpm](https://pnpm.io/) (CI runs Node 24).

```bash
pnpm install
pnpm dev
```

Open http://localhost:5173.

## Scripts

| Script               | What it does                                               |
| -------------------- | ---------------------------------------------------------- |
| `pnpm dev`           | Start the dev server                                       |
| `pnpm build`         | Production build to `dist/`                                |
| `pnpm preview`       | Serve the production build                                 |
| `pnpm deploy`        | Build and deploy to Cloudflare                             |
| `pnpm test`          | Unit tests (Vitest)                                        |
| `pnpm test:coverage` | Unit tests with a coverage summary                         |
| `pnpm test:e2e`      | Browser tests (Playwright, Chromium + cross-browser smoke) |
| `pnpm check`         | Format, lint, type-check, unit tests, license + dup check  |

### Browser testing and the alpha gate

`pnpm test:e2e` runs the full suite on Chromium, the reader, word-finder and
editor-autofocus touch specs on a Pixel 7 Chromium profile, and
`e2e/smoke.spec.ts` — including axe — on Firefox, WebKit and an iPhone 15
profile.

The iPhone entries are Playwright WebKit emulation, not a physical device. The
iOS software keyboard, downloading/importing a backup file, and copying the
share image still need one real-device pass before inviting testers; everything
else in the gate is automated. Keep that gap explicit rather than treating the
emulated run as iOS coverage. The manual checklist lives in
[`.scratch/ios-device-pass/spec.md`](.scratch/ios-device-pass/spec.md).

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
| português (BR) | `pt-br.txt` | [IME USP `br-utf8.txt`](https://www.ime.usp.br/~pf/dicios/)                          | ~262k | CC BY 4.0 (IME-USP) |
| english        | `en.txt`    | [`an-array-of-english-words`](https://github.com/words/an-array-of-english-words)    | ~275k | MIT                 |
| español        | `es.txt`    | [`an-array-of-spanish-words`](https://github.com/words/an-array-of-spanish-words)    | ~637k | MIT                 |
| deutsch        | `de.txt`    | [`an-array-of-german-words`](https://github.com/hexapode/an-array-of-german-words)   | ~117k | MIT                 |
| français       | `fr.txt`    | [`an-array-of-french-words`](https://github.com/words/an-array-of-french-words)      | ~337k | MIT                 |
| italiano       | `it.txt`    | [`an-array-of-italian-words`](https://github.com/hexapode/an-array-of-italian-words) | ~124k | MIT                 |

The word lists keep their own licenses. The application code is **MIT**
([`LICENSE`](LICENSE)); the pt-BR list is **CC BY 4.0** according to the
IME-USP source page, and the other five lists are MIT. The full notices,
including the bundled dependencies, are in
[`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md); the short data notice is
[`public/dictionary/NOTICE`](public/dictionary/NOTICE). The project relies on
the IME-USP page's published CC BY 4.0 statement for the list. The IME-USP
list was prepared from the GPL-2.0 `br.ispell` dictionary;
[ADR-0011](docs/adr/0011-mit-code-and-cc-by-data.md) records that origin and
the fallback if a rights holder ever objects.
[ADR-0007](docs/adr/0007-pt-br-dictionary-licensing.md) is superseded.

## Daily challenge

`/daily` offers one prompt a day from a hand-curated pool in each of the six
dictionary languages: write a palindrome that contains a word, starts or ends
a certain way, has a given center or length, or completes a known half. The
day's pick is deterministic from the local date and language, a prompt only
returns after the rest of its pool has had a day, and the page shows the current streak and longest run. Start writing creates a document
with the prompt attached as a slim banner above the editor; the checker tells
you when the prompt is met, and the banner then offers the Share menu.

The first prompt you complete sets the day; every other language's prompt is
practice. A shared link to another prompt (`/daily?c=…`) is practice too: it
is evaluated and marked complete, but it never writes to the streak. The page
starts in your UI language until you choose a dictionary language; from then
on the prompt and the word finder share that choice. Prompt text is written in
the dictionary language while the rest of the interface follows the UI
language. A started prompt whose draft still exists offers **Continue
writing** instead of creating a second document; if the draft was deleted the
page falls back to **Start writing**, and a completed prompt keeps **Write it
again**. Everything — prompts, streaks, documents — stays in the browser;
there is no account and no server.

## Library and multiple windows

`/saved` is the **Library**: Saved, Drafts and Palindromes views, search,
Open/Read, the Save star, delete with undo/Recently deleted, Import, and a
backup card below the documents. Autosaved drafts stay until you delete them or
the library passes 500 documents; from then on, each new document permanently
removes the draft edited longest ago, without going through Recently deleted.
Saved documents are never removed that way and keep a pinned version, and the
backup is the copy that survives clearing browser data.

**New window** creates a fresh document in another browser window, and each
Library row has **Open in new window**. `/` always starts a new palindrome, so
each browser tab keeps its own document in its own URL (the first new one in
an empty library starts from the localized sample instead of blank). A blank
one offers **Continue “…”**, which goes back to the document edited last. UI,
dictionary and editing preferences are shared between tabs. Opening a document that is
already open in another tab shows a card offering **Open a copy** or **Edit
here anyway**; if two tabs do edit the same document, the save that loses the
revision race forks into a "(copy)" draft with a notice instead of pausing or
overwriting the other tab. Deleting a document that is open in another tab
asks for confirmation first. See
[ADR-0016](docs/adr/0016-independent-tabs.md).

## Share as image

The Share menu can render a finished palindrome as a picture: a card with the
center and outermost mirror pair highlighted and a brand mark. Pick one of
four looks — **Paper** (default), **Violet**, **Editorial** or **Ink** — and a
4:5 portrait or 16:9 landscape shape. A **QR code** linking to the `/p` share
link is optional and off by default; ticking **Add QR code** draws it only
when the code stays scannable, and the dialog explains when the link is too
long for one. Then Download PNG or Copy image (the copy action appears only
where the clipboard accepts images). Everything is drawn locally on a canvas;
no image leaves the browser.

## Analytics

Set your GoatCounter endpoint in a `.env.local` file (see
`.env.local.example`):

```
VITE_GOATCOUNTER_URL=https://yourcode.goatcounter.com/count
```

GoatCounter receives the normalized route only: `/d/<id>` counts as `/d/:id`,
no document title or preview is sent, and the query string (including a local
reader's `?doc=<id>`) is stripped from the payload.

It also counts a small closed set of feature actions as events (`save`,
`finder-insert`, `share-text`, `share-link`, `share-image`, `share-bluesky`,
`challenge-start`, `challenge-complete`). Event names and titles are static
strings from the app; no document text, title, URL or local id is attached.

Cloudflare injects its automatic Web Analytics beacon on the proxied site, but
`public/_headers` does not allow its `https://static.cloudflareinsights.com`
script origin. The beacon is therefore blocked and local document paths never
reach Cloudflare RUM; other sites on the zone keep their analytics.

## Error reporting

Set `VITE_SENTRY_DSN` to the DSN of the EU Sentry project (the DSN is public;
see `.env.local.example`). Production and preview builds send errors when the
DSN is present; local dev stays silent unless `VITE_SENTRY_ENABLE=1`.

The browser SDK reports the route, stack trace, browser/runtime, IP address
and approximate location. It deliberately removes request URLs and payloads,
user fields, breadcrumbs, extras, share-fragment text and local document IDs;
replays and tracing are off, and at most five distinct errors are sent per
page session. The About page discloses the IP/location behavior. Besides
Sentry, GoatCounter counts page views using the normalized route only, without
document titles or local document IDs, plus the closed set of anonymous feature
actions listed above.

Source maps are uploaded at build time when `SENTRY_AUTH_TOKEN` is available
(set it as a **build secret** in Cloudflare; `SENTRY_ORG` and
`SENTRY_PROJECT` are plain build variables). The release name is
`WORKERS_CI_COMMIT_SHA`, and the Vite plugin removes the maps from `dist` after
upload. Never commit the auth token; `.env.sentry-build-plugin` is gitignored.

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

Runs `pnpm check` (format, lint, type-check, unit tests, license check,
single-copy ProseMirror check),
builds (`build.command` in `wrangler.jsonc`), and uploads `dist/` — a failing
check or test blocks the deploy. A production build defaults to
`https://palindromaker.acaua.dev` for the canonical and OG tags; prefix
`VITE_SITE_URL=…` only to build for a different origin. Set
`WORKERS_CI_COMMIT_SHA=$(git rev-parse HEAD)` when deploying manually so the
Sentry release and uploaded source maps match the bundle.

### Storage schema v2

The current release stores each document as a **v2 record** with its own
revision. That revision is compared and written in one IndexedDB transaction,
so two tabs cannot both save the same base. The legacy single-document
migration and the `documents-v1` rollback path were removed; an older build
cannot read v2 content.

Before moving from a pre-v2 build:

1. Export a backup from `/saved` (**Back up**). It is the portable copy.
2. Clear site data only after the backup is saved; v2 does not import v1
   records.
3. An older `documents-v1` build will not show v2 documents. Restore the
   backup only into a build that understands the v2 content model.

After the first successful save the app asks the browser for persistent
storage (`navigator.storage.persist()`); a denial is quiet. That is a
best-effort protection against eviction, not a backup. The schema and its
safety rules are recorded in
[ADR-0012](docs/adr/0012-stored-document-revisions.md); the backup remains the
only durable copy and is not a sync service.

### CI setup (Workers Builds)

1. Cloudflare dashboard → Workers & Pages → **Create → Workers → Import a
   repository** → select `acaua/palindromaker`
2. Add these **build variables** in the Worker's build settings:

   | Variable               | Value                                                       |
   | ---------------------- | ----------------------------------------------------------- |
   | `VITE_GOATCOUNTER_URL` | `https://palindromaker.goatcounter.com/count`               |
   | `VITE_SENTRY_DSN`      | The EU Sentry project DSN (public)                          |
   | `SENTRY_ORG`           | `acauadev`                                                  |
   | `SENTRY_PROJECT`       | `palindromaker`                                             |
   | `SENTRY_AUTH_TOKEN`    | **Secret**: org auth token for source-map upload            |
   | `VITE_SITE_URL`        | Optional override; production defaults to the custom domain |
   | `NODE_VERSION`         | `24`                                                        |

`SENTRY_AUTH_TOKEN` must be marked as a secret in Workers Builds. The build
still succeeds without it, but production stack traces stay minified. The
release name comes from `WORKERS_CI_COMMIT_SHA`; a manual `pnpm deploy` should
set `WORKERS_CI_COMMIT_SHA=$(git rev-parse HEAD)` (or `SENTRY_RELEASE`) so the
uploaded maps match the deployed bundle.

`VITE_SITE_URL` overrides the canonical origin and the absolute OG tags; it
does not change share links, which stay relative to the host the editor is
open on (a preview shares a preview URL).

Build and deploy commands are read from `wrangler.jsonc`, so no other
configuration is needed.
