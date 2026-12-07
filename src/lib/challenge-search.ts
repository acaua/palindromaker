// The two search params the challenge loop uses. Both are ids from the
// curated pool; anything longer than a reasonable id is discarded rather
// than rendered.
const MAX_ID_LENGTH = 120;

const readId = (value: unknown): string | undefined =>
  typeof value === "string" && value.length > 0 && value.length <= MAX_ID_LENGTH
    ? value
    : undefined;

// /d/$id?challenge=<id> — the banner shown while writing a challenge.
export const validateDocumentSearch = (
  search: Record<string, unknown>,
): { challenge?: string } => ({
  challenge: readId(search.challenge),
});

// /daily?c=<id> — a specific prompt, used for shared practice links and a
// deterministic end-to-end test.
export const validateDailySearch = (search: Record<string, unknown>): { c?: string } => ({
  c: readId(search.c),
});
