---
status: accepted
---

# The Liga Ágil community archive is a static, link-only pack

The weekly `#desafiopalindromo` community challenge has no machine-readable
index. Curator announcements on Bluesky are ordinary posts, often reposted,
and the app's own reads are not a complete index: `fetchAuthorFeed` drops
reposts, and base hashtag search returns only a partial page. Inferring
entries from those reads would silently miss weeks, invent numbering, and
turn a link archive into a fragile network dependency. There is also no
weekly owner yet, so "today's challenge" cannot be assumed to update itself.

## Decisions

- **The pack is static, maintainer-owned, and link-only.** The maintainer edits
  `src/lib/community/challenges.csv`; `scripts/community-pack.mjs` validates it
  and generates `src/lib/community/challenges.ts` deterministically, with no
  new dependencies. Rows carry only `number`, `date`, `closesAt`, `curator`,
  `announcement` URL, `results` URL, `tags`, `source`, and `verified`. The pack
  carries `version`, `lastUpdated`, `nextExpected`, and those challenges.
  Validation rejects `closesAt` before the São Paulo start date, and an
  undated CSV row is allowed only for source `x-resgate` (written as an
  explicit `status: "closed"`). There is no runtime network call, dictionary,
  or React in this layer.
- **No theme or participant text is stored or displayed.** Theme permission is
  being requested separately; until it is granted the pack remains pointers
  to the curator's posts. Validation rejects an unknown field such as `theme`
  so text cannot leak into the archive by accident.
- **No auto-detection from Bluesky.** Reposts are dropped by the author-feed
  reader and hashtag search is partial, so the seed contains only the verified
  links supplied by the maintainer: #293 and six X-era resgates whose source is
  `x-resgate`. The source vocabulary (`bluesky`, `x-resgate`,
  `community-export`) records where a link came from, not a live sync.
- **Freshness is explicit, not implied.** `lastUpdated` is edited with the CSV
  and `nextExpected` names the next expected weekly challenge. When
  `nextExpected` has passed, later UI must show that the pack is stale and
  link to Bluesky rather than implying auto-updates.
- **Status is pure and timezone-aware.** `communityStatus` lets a manual
  `status` win (required when an entry has no schedule, as with the closed
  X-era resgates). Otherwise it compares against the entry's São Paulo start
  (`date` at 00:00 `-03:00`) and `closesAt`, treating `closesAt` as the
  closing deadline. `nextCommunityBoundary` returns the next future instant
  among the active start/close (skipped while a manual status overrides them)
  and the day after `nextExpected`, so a later clock hook can schedule a
  refresh without putting `Date.now` in pure code. The daily challenge's
  local-day logic is deliberately untouched.
- **Closed challenges are practice only.** The `/community` page omits the
  numbered tag once a challenge is closed (through the pure `displayTags`
  helper) and says closed entries are practice-only. It does not change the
  daily challenge, streak, or progress code.
- **The archive page is a static, time-aware list.** `/community` lists the
  pack newest first with computed status badges, announcement/results links,
  metadata and tags; `?community=<n>` opens one challenge with a back link, and
  malformed or unknown numbers show a friendly not-found state. A dedicated
  clock hook schedules the earliest pack boundary and refreshes on
  focus/visibility (not the daily local-day hook). Once `nextExpected` has
  passed it shows a hand-maintained stale notice and links to Liga Ágil on
  Bluesky; it does not embed posts or network-fetch anything.
- **No backend, accounts, admin, voting, or semantic theme judging.** There is
  no weekly owner, no write path, and no judging surface in this slice. The
  existing daily challenge union and page are unchanged.

## Consequences

- The seed contains seven verified rows: #293 with its schedule and curator,
  and resgates #36, #44, #87, #123, #137, and #165, all with verified
  announcement URLs and no dates, theme text, results, or curator.
- Adding a week means editing the CSV, updating `lastUpdated` (and
  `nextExpected`), and running `node scripts/community-pack.mjs`; the tests pin
  the generated module, URL validity, unique numbers, and status boundaries.
- `/community` and `?community=<n>` build entirely on this data and the pure
  status/boundary/presentation helpers, without touching storage, network, or
  the daily challenge.
- If theme permission is granted, adding themes is a new decision and schema
  change, not an assumption of this pack.
