// The local calendar day, not UTC: "today" should turn over at the reader's
// midnight. The format sorts and compares as a plain string.
//
// This lives apart from daily-palindrome.ts because the challenge loop also
// needs it, and nothing about a day belongs to Bluesky. The previous-day
// helper stays local-time (noon) so a daylight-saving change cannot skip or
// repeat a date.
export const dayKey = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

// a string that names a real local date, used when validating stored
// progress; "2026-02-31" round-trips to March and is rejected
export const isDayKey = (value: unknown): value is string => {
  if (typeof value !== "string" || !DAY_KEY.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00`);
  return !Number.isNaN(parsed.getTime()) && dayKey(parsed) === value;
};

// the day before a local day key. Noon keeps the arithmetic away from the
// midnight boundary, where a DST jump could otherwise land on the same day.
export const previousDayKey = (day: string): string => {
  const [year, month, date] = day.split("-").map(Number);
  const parsed = new Date(year, month - 1, date, 12);
  parsed.setDate(parsed.getDate() - 1);
  return dayKey(parsed);
};

// a running number for a local calendar day: consecutive days differ by exactly
// one. Counted in UTC from the local date's parts, so a DST change cannot make
// a day longer or shorter than a day.
export const dayNumber = (date: Date): number =>
  Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);

// a local-noon Date for a day key, for callers that need to ask a date-based
// question (challenge selection, for example) about a stored day
export const dateForKey = (day: string): Date => {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date, 12);
};
