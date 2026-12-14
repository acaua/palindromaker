# Bluesky surfaces agree on content labels, and partial searches say so

The hashtag Explore listing applied only the API's post labels, while the
reader applied post labels, record self-labels and malformed label containers.
A self-labeled post could therefore be listed with a palindrome badge and then
lose that palindrome when opened. The merged tag search had the opposite
problem: one throttled spelling was silently dropped, the answer was cached
for the full remote window, and the page looked complete.

## Decisions

- **Hashtag Explore uses the reader's full logged-out policy.** The surface
  applies `post.labels`, `post.recordLabels`, `author.accountLabels` and the
  profile access labels exactly as `loggedOut` does, malformed containers
  included. Account-level access labels are not exempt from a public search:
  a post the reader would restrict must not appear in the list with a
  palindrome badge. The card and the reader cannot disagree about whether a
  listed post has a palindrome.
- **A partial search is a first-class answer.** `searchQueries` returns
  `partial: { failed, rateLimited, retryAt }` when some spellings answered and
  others did not. Explore keeps the results, says the list may be incomplete,
  and holds the retry on the throttle countdown. A partial answer uses a
  `RATE_LIMIT_SECONDS` stale time instead of the five-minute remote window, so
  the missing spelling is tried again after the cooldown. Only a search where
  every spelling failed is the ordinary failure state.
- **A list that moderation emptied is not an empty search.** The hashtag
  search carries `surfaceListing`'s `restricted` and `allRestricted` through
  the hook. A visible list says how many posts were withheld; a list with no
  visible items says every loaded result was hidden. The partial warning stays
  the live region; the hidden count is stable text.
- **The rate-limit map is bounded.** Expired entries are pruned and the map is
  capped at 100 keys, so a long session touching searches, threads and feeds
  cannot grow it without limit.
- **Extraction compares the checker's letters and keeps whole source
  characters.** A character that normalizes into several letters (a Hangul
  syllable) contributes one letter per normalized code point. A candidate is
  expanded to its source characters' edges and must still be symmetric; the
  raw slice returned is therefore a palindrome the reader will validate the
  same way. A syllable-level palindrome such as "가나가" is not one.
- **Astral letters are not letters to the library either.** The document,
  reader, library count and dedupe all use the checker's UTF-16 unit walk. A
  text the editor reports as having no letters is not called a palindrome by
  the library. (Superseded by
  [ADR-0014](0014-code-point-checker.md): the checker is now code-point aware.)

## Consequences

- `letters.ts`'s counts and keys match `doc-analysis.ts`; astral code points
  whose surrogate halves the checker could not see did not count before
  ADR-0014.
- Explore can show a partial list with a warning and a held retry, which is
  more useful than an empty page and more honest than a complete-looking one.
- The tests pin the full moderation parity, a Hangul syllable versus a Jamo run,
  the partial metadata/countdown, and the rate-limit cap.
