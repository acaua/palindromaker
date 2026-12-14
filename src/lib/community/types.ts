// The link-only community challenge archive. It deliberately carries no theme
// text and no participant palindromes: the pack is a set of pointers to the
// curator's announcement (and, once known, the results), not a copy of the
// posts. Theme permission is still being requested.
export type CommunityStatus = "upcoming" | "open" | "closed";

export type CommunitySource = "bluesky" | "x-resgate" | "community-export";

export interface CommunityChallenge {
  number: number;
  // YYYY-MM-DD; the challenge starts at 00:00 America/Sao_Paulo (-03:00)
  date?: string;
  // ISO timestamp with an explicit offset (the authoring timezone is -03:00)
  closesAt?: string;
  curator?: string;
  announcement: string;
  results?: string;
  tags: readonly string[];
  // manual override; required when both date and closesAt are absent
  status?: CommunityStatus;
  source: CommunitySource;
  verified: boolean;
}

export interface CommunityPack {
  version: number;
  // YYYY-MM-DD, the day the pack was last edited by the maintainer
  lastUpdated: string;
  // YYYY-MM-DD, the day the next weekly challenge is expected; the later UI
  // shows a stale notice and links to Bluesky once this day has passed
  nextExpected?: string;
  challenges: readonly CommunityChallenge[];
}
