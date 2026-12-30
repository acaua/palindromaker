# AGENTS.md

Palindromaker: a React 19 + TypeScript (strict) single-page editor for crafting palindromes, built on TipTap 3 (ProseMirror) with two custom extensions, toolchained on Vite+ (Vite 8 + Vitest + Oxlint + Oxfmt via `vp`).

## Commands

Toolchain lives in `vp` (installed automatically as a devDependency; scripts run it through pnpm).

| Command                       | Purpose                                                                  |
| ----------------------------- | ------------------------------------------------------------------------ |
| `pnpm dev`                    | Dev server at http://localhost:5173                                      |
| `pnpm test`                   | Unit tests (Vitest), single run                                          |
| `pnpm test:coverage`          | Unit tests plus a coverage summary                                       |
| `pnpm test:e2e`               | Playwright (Chromium full + cross-browser smoke), auto-starts `pnpm dev` |
| `pnpm build` / `pnpm preview` | Static build to `dist/` / serve it                                       |

- `pnpm check` = `vp check` (format, lint, type check through Vite+'s bundled tsgo; there is no separate `typecheck` script) **plus** unit tests, `pnpm check:licenses` and `pnpm check:single-copies`. The bare `vp check` runs no tests.
- `pnpm deploy` builds via `build.command` in `wrangler.jsonc` (`pnpm check && vp build`), so a failing test, disallowed license or duplicated ProseMirror package blocks a deploy.
- Deploys are Cloudflare Workers Builds on GitHub pushes (`main` → production, other branches → preview URLs). GitHub Actions (`.github/workflows/ci.yml`) only checks: a `vp check` + `pnpm test:coverage` + license + single-copy job on Node 24 via `voidzero-dev/setup-vp`, and in parallel (no `needs:`) a Playwright job in `mcr.microsoft.com/playwright:v<version>-noble` with 4 workers. Bump that image tag in lockstep with `@playwright/test`, or the browsers cannot be found.
- Visual baselines (`e2e/visual.spec.ts-snapshots/`) are rendered in that container, so the spec skips outside CI. Regenerate by dispatching `ci.yml` with `update-snapshots: true`, then `gh run download <run-id> -n visual-snapshots -D e2e/visual.spec.ts-snapshots` and commit.
- `e2e/shoot-app.mjs` (manual, dev server running) screenshots four breakpoints in three states into gitignored `screenshots/`; `e2e/resolve-playwright.mjs` re-exports Playwright's chromium because pnpm does not hoist it.
- Single test: `pnpm test src/lib/mirror-edit.test.ts` (filters are passed through to Vitest).
- One environment: `pnpm exec vp test run --project unit` (node) or `--project dom` (happy-dom).
- Pre-commit (`.vite-hooks/pre-commit` → `vp staged --fail-on-changes`, configured in the `staged` block of `vite.config.ts`) runs Oxfmt, Oxlint `--fix`, and `vitest related --run` on staged files. The `.vite-hooks/_` dispatcher is gitignored and recreated by `vp config` (the `prepare` script) / `vp hooks enable`. `VP_GIT_HOOKS=0` (or `HUSKY=0`) disables hooks per environment.
- `prepare` is deliberately `vp config --no-agent`: a bare `vp config` also updates coding-agent instruction files (this one included), and the project opts out — don't run `vp config --agent` expecting to keep hand-written content here.

## Dependencies

- Version policy: `vite-plus`, and the `vite`/`vitest` pins in the `pnpm-workspace.yaml` catalog, stay in lockstep — `vite` is aliased to `@voidzero-dev/vite-plus-core` and `vitest` is pinned to the version `vp test` bundles (`vp toolchain` prints the pair). Don't bump them independently.
- `@vitest/coverage-v8` is a catalog entry pinned equal to `vitest`; the coverage floor (85% statements/functions, 80% branches, 88% lines) lives in `vite.config.ts`. CI runs `pnpm test:coverage`; deploys run the plain suite.
- TypeScript stays on 6.x for now: the 7.0 `typescript` package is the native build and exposes almost no JS compiler API, so `@eslint-react`'s `ts-api-utils` cannot load it. Type checking itself runs through Vite+'s bundled `tsrs`/tsgolint, not the `typescript` package.
- pnpm 11 records freshly published pins in `minimumReleaseAgeExclude`; keep those entries with the lockfile or a frozen install fails the release-age gate.
- `pnpm-workspace.yaml` overrides floor `cross-spawn` and `eslint` (the auto-installed peer of `@eslint-react`, which `pnpm update` never moves) past security advisories; raise them when bumping the lint chain and keep `pnpm audit` clean.
- ProseMirror and TipTap must resolve to a single copy each: two copies of `prosemirror-transform` make `ReplaceStep instanceof` fail in `mirror-extension.ts` and mirror editing silently stops. `pnpm check:single-copies` (`scripts/check-single-copies.mjs`) reads the lockfile and fails on a second version; fix it with `pnpm why <name>` and a pnpm override.

## Conventions

- Path alias `@/*` → `src/*` (configured in both `tsconfig.json` and `vite.config.ts`).
- `verbatimModuleSyntax` + `noUnusedLocals/Parameters` are on: type-only imports must use `import type`.
- Tests are colocated in `src/`, and the extension picks the environment (two Vitest projects in `vite.config.ts`): `*.test.ts` is plain logic in node, `*.test.tsx` renders React in happy-dom with Testing Library (`src/test/setup.ts` registers RTL's `cleanup`, which does not self-register without Vitest globals). `e2e/` is Playwright, excluded from Vitest. Note `test.exclude` at the root does not cascade into projects.
- Tests import from `vite-plus/test` (Vite+ re-exports upstream Vitest); `declare module 'vitest'` augmentations stay on the upstream module.
- Oxlint lint/format config lives in the `lint`/`fmt` blocks of `vite.config.ts` (the ESLint rules were ported by `vp migrate`; `@eslint-react` runs through Oxlint's JS-plugin bridge). `jsx-a11y` is enabled natively; `prefer-tag-over-role` is off because the virtualized list and the live-status wrappers use explicit roles on purpose, and `reader.tsx` disables the two interaction rules for its deliberate tap-triggered, non-focusable text surface (the stepper is the accessible path).
- Component tests use Testing Library only; there is no `jest-dom` or `user-event`, so assert on `textContent`/`getAttribute` and drive the UI with `fireEvent`. happy-dom puts spaces between the inked spans of a card's accessible name ("Le v el"), so find a card with `cardLink` (`src/test/card-link.ts`).
- `src/lib/` is framework-agnostic (no React); React hooks live in `src/hooks/` and components in `src/components/`.
- Interactive controls are at least 44px on phones, via `max-md:min-h-11` (icon-only buttons also `max-md:min-w-11`); an inline control in a sentence needs `max-md:inline-flex max-md:items-center` as well, since `min-height` is ignored on an inline box.

## Architecture

Per-module detail lives in [`docs/architecture.md`](docs/architecture.md); read the section for the area you touch. The map:

- **The reading**: `src/lib/check-palindrome.ts` (the checker, code-point units) → `letter-space.ts` (the only translator from text indexes to letters, Center and Gap) → `doc-analysis.ts` (document positions, memoized per doc) and `reader-analysis.ts` (graphemes). `letter-palette.ts` names the role classes every surface paints with.
- **Editor**: `src/components/editor.tsx` over `src/lib/editor-schema.ts`, with two TipTap extensions: `palindrome-extension.ts` (decorations) and `mirror-extension.ts` (mirror editing; position math in `mirror-edit.ts`). `word-insert.ts` owns word inserts and `WordInsertMode`; `editor-facts.ts` is the footer's one derived view.
- **Documents and storage**: `app-environment.ts` opens the one environment (storage, prefs, IndexedDB content backend, presence); `documents.ts` + `versions.ts` are the document model; `document-session.ts` is the editor-free session core (`use-document-session.ts` binds it); every save crosses `stored-write.ts`; `tab-presence.ts` is the per-document Web Lock. `storage.ts` is the only module that touches `localStorage`.
- **Pages and routing**: `src/router.tsx` (code-based TanStack Router, lazy pages), `src/lib/navigation.ts` (`NAV_ENTRIES`), `document-page.tsx`, `saved-page.tsx`, `daily-challenge-page.tsx`, `explore-page.tsx`, `reader-page.tsx`, `about-page.tsx`.
- **Network reads**: TanStack Query (`src/queries/`), `shared-request.ts`, the `read-state.ts` vocabulary; Bluesky in `bluesky-api.ts`, `bluesky-surface.ts`, `bluesky-post.ts`, `bluesky-thread.ts`; dictionaries in `dictionary.ts` + `use-dictionary.ts`.
- **Sharing**: `share-link.ts` (the `#t=` format), `clipboard.ts`, and the share card (`share-card.ts` layout, `share-card-canvas.ts`, `share-card-qr.ts`).
- **i18n**: `src/lib/i18n.ts` and the six tables in `src/lib/messages/`; every user-facing string goes into all six.
- **Telemetry**: `goatcounter.ts`, `error-reporting.ts` and `sentry-sdk.ts` (the only `@sentry/react` import).

## Gotchas

- Document bodies and timelines are in IndexedDB, so opening a document, the history drawer, backup and import are asynchronous and have loading states. Unit tests use the localStorage backend (happy-dom has no IndexedDB); the IndexedDB implementation is tested with `fake-indexeddb` (`content-backend.test.ts`) and exercised end to end in Chromium. The e2e `saved(page, text)` helper polls the `docs` object store, not localStorage: document content is no longer there, only the index, prefs, revisions and the per-document journals.
- The storage model is schema v2: every stored document carries a `revision`, and saves compare-and-write it in one IndexedDB transaction. The legacy single-document migration and `documents-v1` rollback are gone; a pre-v2 browser must export a backup and clear site data. The library has no document cap and never deletes on its own (ADR-0018); a corrupt timeline makes a backup partial, and `navigator.storage.persist()` is requested after the first successful save. See ADR-0012.
- Web Locks presence is advisory and secure-context only: on a plain-HTTP origin `navigator.locks` is absent, the open-elsewhere card never appears, and the fork is the only guard (the revision compare still prevents an overwrite). Two-tab Playwright tests must open their pages from one `browser context` (shared localStorage, IndexedDB and Web Locks; `sessionStorage` stays per page, though a duplicated tab inherits a copy), and deleting a document live in another tab goes through the library's "Delete anyway" confirmation.
- `RouterProvider` resolves the router's initial location asynchronously and
  its first render is empty: component tests that wrap components in a
  memory-history router must await the routed content before querying (see
  `site-header.test.tsx`).
- Route pages are lazy (`React.lazy` + `Suspense`, not TanStack's
  `lazyRouteComponent`: that helper calls `use()` conditionally and React 19
  warns on every first render — the attached `preload` keeps intent
  preloading). An e2e audit must await the page's content before running axe,
  or it audits the pending skeleton; `share.spec.ts` waits for the reader
  heading for exactly this reason.
- happy-dom has no layout, so a virtualizer measures a 0px scroll container
  and renders **no rows**: component tests can assert the results header and
  the panel's states, but never a row. `ResultRow` is exported for that
  reason and tested directly; the virtualization itself is only observable
  in Playwright.
- A first visit has mirror editing on, so an e2e test that types a whole text must call `writeFreely(page)` first (`replaceAll` does), and one that needs a finished palindrome calls `loadExample(page)`: `/` opens blank. Redo, the favorite and History sit behind the card's More button (`chooseMore`); `keepVersion` keeps a version at once through the save shortcut. In the Library, Read, New window and Delete sit behind a card's ⋯ (`openActions`, `deleteNewest`).
- The slow keystroke pacing in `e2e/palindromaker.spec.ts` is needed for
  ProseMirror's selection sync to keep up with synthetic CDP input; it is
  relied upon, don't "optimize" it away.
- Playwright's webServer reuses whatever is already listening on 5173
  (`reuseExistingServer`): a stale dev server from another toolchain state
  makes the whole e2e suite fail with render timeouts for no test-visible
  reason — `lsof -nP -iTCP:5173 -sTCP:LISTEN` and kill it first.
- Playwright tests need Chromium, Firefox and WebKit installed: `pnpm exec playwright install chromium firefox webkit`. `pnpm test:e2e` runs the full suite on Chromium, the reader/finder/editor-autofocus touch specs on a Pixel 7 Chromium project, and `e2e/smoke.spec.ts` on Chromium, Firefox, WebKit and mobile Safari.
- On macOS 27, Playwright's Firefox 162 exits with "Could not find profile folder" when launched as a bare binary because TCC protects the real Firefox app-data directory. `playwright.config.ts` gives the Firefox project a fresh `CFFIXED_USER_HOME` on darwin (the Playwright issue #42768 workaround); do not remove it. CI on Linux does not need it.
- Letter marks are role classes: `letterClasses()` in `src/lib/letter-palette.ts` turns a letter's roles into `letter-first`, `letter-second`, `letter-center-first`, `letter-tint-second`, `letter-open`, `letter-clash` and so on, and `src/styles/globals.css` styles them. A letter can have several, and the later CSS rule wins, so their order there matters. The e2e suite asserts on those names. Colors are named by role in the same file's `@theme` (`page`, `main`, `muted`, `line`, `first`, `second`…): use those, not Tailwind hues; amber and red are only for warnings and errors.
- `e2e/navigation.spec.ts` opens `/about` directly and expects it to render; that relies on `not_found_handling: "single-page-application"` in `wrangler.jsonc` (the static host serves the SPA for every path) — a local preview that lacks the fallback will fail this test.
- `e2e/share.spec.ts` copies the link by opening the Share dropdown and clicking Copy link, whose "Copied!" feedback **renames the trigger**: locate asserted states by the copied name, not the resting one. Clipboard coverage grants `test.use({ permissions: ["clipboard-read", "clipboard-write"] })` and polls `navigator.clipboard.readText` because the read races the copy.
- `pnpm test:e2e` runs `e2e/reader.spec.ts`, `e2e/word-finder-mobile.spec.ts` and `e2e/editor-mobile.spec.ts` twice: under Desktop Chrome and under a Chromium `devices["Pixel 7"]` project scoped in `playwright.config.ts` to those specs (never iPhone/WebKit — the suite installs Chromium only; the finder spec pins its own 375×667 viewport to catch the collapsed-results regression, and the editor-mobile spec skips itself outside the mobile project). The `chromium` project has no `testMatch`, so the specs run there too — the finder one is viewport-pinned rather than mobile-only, so the second run repeats it. The editor, dictionary and Bluesky suites stay desktop-only; the touch tests guard themselves with `test.info().project.name === "mobile"`.
- Don't move the dictionary build into a Web Worker without measuring first: es is 637k words, and structured-cloning the built dictionary back to the main thread was measured at ~213ms against ~282ms to build it, so a worker buys almost nothing. Slicing the build (`buildDictionaryIncrementally`) removed the blocking instead. Loading es still costs ~97MB of heap; dropping the previous language on a switch keeps only one dictionary resident, and `DICTIONARY_GC_TIME` frees the active one five minutes after the panel unmounts. Cutting the single-language heap needs a different data structure (one flat string + offset/hash `Uint32Array`s, which _are_ cheap to transfer), not a worker.
- Tightening the `public/_headers` CSP must keep the Bluesky allowlist (`connect-src` for the API, `frame-src` for post embeds) and must keep Cloudflare's `https://static.cloudflareinsights.com` script origin **out** of `script-src`: Cloudflare injects its automatic Web Analytics beacon on the proxied site, and blocking its script is what keeps local document paths out of Cloudflare RUM (other sites on the zone are unaffected). Dev/preview never serve `_headers` and the e2e suite stubs every Bluesky host, so a regression breaks Explore and the post reader on deploys only. `src/lib/security-headers.test.ts` pins the allowlists, the EU Sentry ingest host, HSTS and that the Cloudflare beacon stays blocked.
- Visual regression baselines are Linux-container pixels: run `pnpm test:e2e` locally and `e2e/visual.spec.ts` reports skipped, which is expected. Update the baselines only through the `update-snapshots` workflow dispatch so they come from the same container image as CI.
- `src/lib/sentry-sdk.ts` is deliberately the only file that imports `@sentry/react`; adding a namespace import there or in `error-reporting.ts` pulls the whole SDK (hundreds of kB) into a chunk instead of the three calls the app makes.
- Sentry's DSN is public and may live in `.env.local`; `SENTRY_AUTH_TOKEN` is a secret and belongs only in Workers Builds (or the gitignored `.env.sentry-build-plugin`). Never commit either file. Source maps are uploaded and deleted; a build without the token still succeeds but leaves production stacks minified. The project keeps IP/geo deliberately, so the About privacy copy must keep saying so; do not add replays or tracing without revisiting that copy and the free-plan quota.
- The application code is MIT and the dictionaries are CC BY 4.0/MIT, not GPL. Do not change `package.json`'s license or add a GPL/AGPL/SSPL production dependency without updating `THIRD_PARTY_NOTICES.md` and the ADR; `pnpm check:licenses` enforces the dependency side. The pt-BR data's CC BY conclusion comes from the IME-USP page, which the project relies on; the underlying br.ispell dictionary is GPL-2.0 and that origin is recorded in ADR-0011 for transparency. Reread ADR-0011 before changing the data or the license.

## Agent skills

### Issue tracker

Issues live as local markdown files under `.scratch/<feature>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Five canonical triage roles; label string equals the role name (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `CONTEXT.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
