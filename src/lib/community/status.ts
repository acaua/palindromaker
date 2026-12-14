import type { CommunityChallenge, CommunityPack, CommunityStatus } from "@/lib/community/types";

type TimeInput = Date | number;

const toMillis = (now: TimeInput): number => (typeof now === "number" ? now : now.getTime());

// America/Sao_Paulo has no daylight saving since 2019, so the archive can use
// the fixed -03:00 offset for date-only starts instead of the runtime's local
// timezone (which may be anywhere).
const startOfDay = (day: string): number => Date.parse(`${day}T00:00:00-03:00`);

const parseInstant = (instant: string): number => Date.parse(instant);

const requireTime = (value: number, label: string): number => {
  if (Number.isNaN(value)) throw new Error(`invalid ${label}`);
  return value;
};

// The manual status wins so a closed X-era resgate (no dates at all) and a
// manually pinned state are possible. Otherwise a challenge is upcoming
// before its São Paulo midnight start, open until closesAt, and closed from
// closesAt on. Entries without any schedule must say what they are.
export const communityStatus = (challenge: CommunityChallenge, now: TimeInput): CommunityStatus => {
  if (challenge.status !== undefined) return challenge.status;

  const startsAt =
    challenge.date === undefined
      ? undefined
      : requireTime(
          startOfDay(challenge.date),
          `date for community challenge #${challenge.number}`,
        );
  const closesAt =
    challenge.closesAt === undefined
      ? undefined
      : requireTime(
          parseInstant(challenge.closesAt),
          `closesAt for community challenge #${challenge.number}`,
        );

  if (startsAt === undefined && closesAt === undefined) {
    throw new Error(
      `community challenge #${challenge.number} needs a date, closesAt, or an explicit status`,
    );
  }

  const current = toMillis(now);
  if (closesAt !== undefined && current >= closesAt) return "closed";
  if (startsAt !== undefined && current < startsAt) return "upcoming";
  return "open";
};

const nextDay = (day: string): string => {
  const [year, month, date] = day.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, date + 1));
  const y = String(next.getUTCFullYear()).padStart(4, "0");
  const m = String(next.getUTCMonth() + 1).padStart(2, "0");
  const d = String(next.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const nextExpectedBoundary = (nextExpected: string | undefined): number | undefined =>
  nextExpected === undefined
    ? undefined
    : requireTime(startOfDay(nextDay(nextExpected)), "nextExpected");

// A pack turns stale at Monday 00:00 São Paulo time after nextExpected: the
// expected day has fully passed. A pack without nextExpected makes no claim
// about a next week, so it is never marked stale.
export const isCommunityPackStale = (pack: CommunityPack, now: TimeInput): boolean => {
  const boundary = nextExpectedBoundary(pack.nextExpected);
  return boundary !== undefined && toMillis(now) >= boundary;
};

// The next instant any status or staleness answer can change: the challenge
// start, its closesAt, or the end of the nextExpected day (so a pack whose
// expected Sunday has passed turns stale at Monday 00:00 São Paulo time).
// A manual status cannot change at the date boundaries, so those are skipped
// while it is set. Strictly future values only, and null when nothing further
// is scheduled.
export const nextCommunityBoundary = (
  challenge: CommunityChallenge,
  nextExpected: string | undefined,
  now: TimeInput,
): Date | null => {
  const current = toMillis(now);
  const candidates: number[] = [];
  if (challenge.status === undefined) {
    if (challenge.date !== undefined) {
      candidates.push(
        requireTime(
          startOfDay(challenge.date),
          `date for community challenge #${challenge.number}`,
        ),
      );
    }
    if (challenge.closesAt !== undefined) {
      candidates.push(
        requireTime(
          parseInstant(challenge.closesAt),
          `closesAt for community challenge #${challenge.number}`,
        ),
      );
    }
  }
  const expected = nextExpectedBoundary(nextExpected);
  if (expected !== undefined) candidates.push(expected);

  let next: number | undefined;
  for (const candidate of candidates) {
    if (candidate > current && (next === undefined || candidate < next)) next = candidate;
  }
  return next === undefined ? null : new Date(next);
};

// The earliest future boundary across every entry (statuses of all cards)
// and the pack-level nextExpected staleness. A clock hook schedules one timer
// for this instant instead of one per card.
export const nextCommunityPackBoundary = (pack: CommunityPack, now: TimeInput): Date | null => {
  const current = toMillis(now);
  let next: number | undefined;
  const consider = (candidate: number | undefined) => {
    if (
      candidate !== undefined &&
      candidate > current &&
      (next === undefined || candidate < next)
    ) {
      next = candidate;
    }
  };

  for (const challenge of pack.challenges) {
    const boundary = nextCommunityBoundary(challenge, undefined, current);
    if (boundary !== null) consider(boundary.getTime());
  }
  consider(nextExpectedBoundary(pack.nextExpected));
  return next === undefined ? null : new Date(next);
};
