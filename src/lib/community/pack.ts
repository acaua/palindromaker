import type {
  CommunityChallenge,
  CommunityPack,
  CommunitySource,
  CommunityStatus,
} from "@/lib/community/types";

const SOURCES: readonly CommunitySource[] = ["bluesky", "x-resgate", "community-export"];
const STATUSES: readonly CommunityStatus[] = ["upcoming", "open", "closed"];

const PACK_KEYS = new Set(["version", "lastUpdated", "nextExpected", "challenges"]);
const CHALLENGE_KEYS = new Set([
  "number",
  "date",
  "closesAt",
  "curator",
  "announcement",
  "results",
  "tags",
  "status",
  "source",
  "verified",
]);

const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const INSTANT_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;
const TAG_PATTERN = /^#[^\s#]+$/;

export const communityChallengeByNumber = (
  pack: CommunityPack,
  number: number,
): CommunityChallenge | undefined =>
  pack.challenges.find((challenge) => challenge.number === number);

export const latestCommunityChallenge = (pack: CommunityPack): CommunityChallenge | undefined => {
  let latest: CommunityChallenge | undefined;
  for (const challenge of pack.challenges) {
    if (latest === undefined || challenge.number > latest.number) latest = challenge;
  }
  return latest;
};

export interface CommunityPackSummary {
  total: number;
  verified: number;
  lastNumber: number | null;
}

export const communityPackSummary = (pack: CommunityPack): CommunityPackSummary => {
  let verified = 0;
  let lastNumber: number | null = null;
  for (const challenge of pack.challenges) {
    if (challenge.verified) verified += 1;
    if (lastNumber === null || challenge.number > lastNumber) lastNumber = challenge.number;
  }
  return { total: pack.challenges.length, verified, lastNumber };
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isDay = (value: unknown): value is string => {
  if (typeof value !== "string") return false;
  const match = DAY_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
};

const isInstant = (value: unknown): value is string =>
  typeof value === "string" && INSTANT_PATTERN.test(value) && !Number.isNaN(Date.parse(value));

const isHttpsUrl = (value: unknown): boolean => {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname !== "";
  } catch {
    return false;
  }
};

// Returns human-readable issues; an empty array means the pack is valid. The
// generator validates before writing, and the tests use this to pin the rules
// (unique numbers, real URLs, known sources, no theme field, explicit status
// when an entry has no schedule).
export const validateCommunityPack = (pack: unknown): string[] => {
  const errors: string[] = [];
  if (!isRecord(pack)) return ["pack must be an object"];

  for (const key of Object.keys(pack)) {
    if (!PACK_KEYS.has(key)) errors.push(`pack has unknown field "${key}"`);
  }
  if (pack.version !== 1) errors.push("pack.version must be 1");
  if (!isDay(pack.lastUpdated)) errors.push("pack.lastUpdated must be a YYYY-MM-DD date");
  if (pack.nextExpected !== undefined && !isDay(pack.nextExpected)) {
    errors.push("pack.nextExpected must be a YYYY-MM-DD date");
  }
  if (!Array.isArray(pack.challenges)) {
    errors.push("pack.challenges must be an array");
    return errors;
  }

  const seen = new Set<number>();
  pack.challenges.forEach((entry, index) => {
    const label = `challenges[${index}]`;
    if (!isRecord(entry)) {
      errors.push(`${label} must be an object`);
      return;
    }

    const number = entry.number;
    let name = label;
    if (typeof number !== "number" || !Number.isInteger(number) || number <= 0) {
      errors.push(`${label}.number must be a positive integer`);
    } else {
      name = `#${number}`;
      if (seen.has(number)) errors.push(`duplicate challenge number #${number}`);
      else seen.add(number);
    }

    for (const key of Object.keys(entry)) {
      if (!CHALLENGE_KEYS.has(key)) errors.push(`${name} has unknown field "${key}"`);
    }
    if (entry.date !== undefined && !isDay(entry.date)) {
      errors.push(`${name} date must be a YYYY-MM-DD date`);
    }
    if (entry.closesAt !== undefined && !isInstant(entry.closesAt)) {
      errors.push(`${name} closesAt must be an ISO timestamp with a timezone`);
    }
    if (isDay(entry.date) && isInstant(entry.closesAt)) {
      const startsAt = Date.parse(`${entry.date}T00:00:00-03:00`);
      const closesAt = Date.parse(entry.closesAt);
      if (closesAt < startsAt) {
        errors.push(`${name} closesAt must not be before the challenge date`);
      }
    }
    if (entry.date === undefined && entry.closesAt === undefined && entry.status === undefined) {
      errors.push(`${name} needs date, closesAt, or an explicit status`);
    }
    if (
      entry.curator !== undefined &&
      (typeof entry.curator !== "string" || entry.curator.trim() === "")
    ) {
      errors.push(`${name} curator must be a non-empty string`);
    }
    if (!isHttpsUrl(entry.announcement)) {
      errors.push(`${name} announcement must be an https URL`);
    }
    if (entry.results !== undefined && !isHttpsUrl(entry.results)) {
      errors.push(`${name} results must be an https URL`);
    }
    if (
      !Array.isArray(entry.tags) ||
      entry.tags.length === 0 ||
      entry.tags.some((tag) => typeof tag !== "string" || !TAG_PATTERN.test(tag))
    ) {
      errors.push(`${name} tags must be a non-empty array of hashtags`);
    } else if (new Set(entry.tags).size !== entry.tags.length) {
      errors.push(`${name} tags must not repeat`);
    }
    if (
      entry.status !== undefined &&
      (typeof entry.status !== "string" || !STATUSES.includes(entry.status as CommunityStatus))
    ) {
      errors.push(`${name} status must be upcoming, open, or closed`);
    }
    if (typeof entry.source !== "string" || !SOURCES.includes(entry.source as CommunitySource)) {
      errors.push(`${name} has unknown source ${JSON.stringify(entry.source)}`);
    }
    if (typeof entry.verified !== "boolean") errors.push(`${name}.verified must be a boolean`);
  });

  return errors;
};
