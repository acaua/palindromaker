import { dayKey, isDayKey, previousDayKey } from "@/lib/local-day";
import { readJson } from "@/lib/storage";
import type { StorageLike } from "@/lib/storage";

export const CHALLENGE_STORAGE_KEY = "palindromaker:challenge:v1";

// The stored history is only day keys plus the longest run ever seen. The
// longest is stored because the day list is pruned; the current run is
// always derived from today, so a missed day resets it without a write.
// Ten years of day keys is still a tiny value, and it keeps a long streak
// readable after pruning; the stored longest covers anything older.
const MAX_DAYS = 4000;

interface StoredProgress {
  version: 1;
  days: string[];
  longest: number;
  // The prompt that completed the most recent day. Without it a day marked
  // complete cannot say which language's prompt earned it, and every other
  // language would look completed too.
  completed?: { day: string; id: string };
}

export interface ChallengeProgress {
  // the run that is still alive: consecutive completed days ending today or
  // yesterday; 0 once a whole day has been missed
  current: number;
  longest: number;
  completedToday: boolean;
  // which prompt completed today, when the day was recorded after the id was
  // stored; null for a legacy day or when today is not complete
  completedChallengeId: string | null;
  days: readonly string[];
}

const EMPTY_PROGRESS: ChallengeProgress = {
  current: 0,
  longest: 0,
  completedToday: false,
  completedChallengeId: null,
  days: [],
};

const decode = (storage: Pick<Storage, "getItem"> | null): StoredProgress => {
  const parsed = readJson(storage, CHALLENGE_STORAGE_KEY);
  if (typeof parsed !== "object" || parsed === null) {
    return { version: 1, days: [], longest: 0 };
  }
  const { version, days, longest, completed } = parsed as {
    version?: unknown;
    days?: unknown;
    longest?: unknown;
    completed?: unknown;
  };
  if (version !== 1 || !Array.isArray(days)) {
    return { version: 1, days: [], longest: 0 };
  }
  const cleanDays = [...new Set(days.filter(isDayKey))].sort();
  const cleanLongest =
    typeof longest === "number" && Number.isInteger(longest) && longest >= 0 ? longest : 0;
  let cleanCompleted: StoredProgress["completed"];
  if (typeof completed === "object" && completed !== null) {
    const candidate = completed as { day?: unknown; id?: unknown };
    if (isDayKey(candidate.day) && typeof candidate.id === "string" && candidate.id !== "") {
      cleanCompleted = { day: candidate.day, id: candidate.id };
    }
  }
  return {
    version: 1,
    days: cleanDays,
    longest: cleanLongest,
    ...(cleanCompleted ? { completed: cleanCompleted } : {}),
  };
};

const consecutiveEndingAt = (days: ReadonlySet<string>, day: string): number => {
  let count = 0;
  let cursor = day;
  while (days.has(cursor)) {
    count += 1;
    cursor = previousDayKey(cursor);
  }
  return count;
};

// The streak is still alive until a whole day is missed: before today's
// completion it shows the run ending yesterday; after it, the run ending
// today. A latest completion older than yesterday means the run is gone.
const currentStreak = (days: readonly string[], today: string): number => {
  const set = new Set(days);
  let latest: string | undefined;
  for (let index = days.length - 1; index >= 0; index -= 1) {
    if (days[index] <= today) {
      latest = days[index];
      break;
    }
  }
  if (latest === undefined) return 0;
  if (latest !== today && latest !== previousDayKey(today)) return 0;
  return consecutiveEndingAt(set, latest);
};

const longestRun = (days: readonly string[], storedLongest: number): number => {
  if (days.length === 0) return storedLongest;
  let longest = Math.max(storedLongest, 1);
  let run = 1;
  for (let index = 1; index < days.length; index += 1) {
    if (previousDayKey(days[index]) === days[index - 1]) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longest) longest = run;
  }
  return longest;
};

const summarize = (stored: StoredProgress, today: string): ChallengeProgress => ({
  current: currentStreak(stored.days, today),
  longest: longestRun(stored.days, stored.longest),
  completedToday: stored.days.includes(today),
  completedChallengeId: stored.completed?.day === today ? stored.completed.id : null,
  days: stored.days,
});

export const readChallengeProgress = (
  storage: Pick<Storage, "getItem"> | null,
  today: string = dayKey(new Date()),
): ChallengeProgress => {
  if (!storage) return EMPTY_PROGRESS;
  return summarize(decode(storage), today);
};

export interface CompletionInput {
  // the day the challenge belongs to; only today's run counts
  day: string;
  today?: string;
  // the prompt that earned the day, kept so another language's prompt is
  // shown as practice rather than completed
  challengeId: string;
}

export interface CompletionResult {
  // false for practice, a repeated completion, or a blocked store
  counted: boolean;
  progress: ChallengeProgress;
}

// Records a completed challenge. Idempotent per day, and only today's
// challenge counts: a shared practice link can be completed without moving
// the streak. The write is best effort, like prefs.
export const recordChallengeCompletion = (
  storage: StorageLike | null,
  { day, today = dayKey(new Date()), challengeId }: CompletionInput,
): CompletionResult => {
  const stored = decode(storage);
  const progress = summarize(stored, today);
  if (day !== today || progress.completedToday) {
    return { counted: false, progress };
  }

  const days = [...new Set([...stored.days, today])].sort();
  const longest = Math.max(stored.longest, longestRun(days, 0));
  const kept = days.slice(-MAX_DAYS);
  const next: StoredProgress = {
    version: 1,
    days: kept,
    longest,
    completed: { day: today, id: challengeId },
  };

  let wrote = false;
  if (storage) {
    try {
      storage.setItem(CHALLENGE_STORAGE_KEY, JSON.stringify(next));
      wrote = true;
    } catch {
      // a blocked or full store still shows the completion; it just cannot
      // remember the streak across reloads
    }
  }

  return { counted: wrote, progress: summarize(next, today) };
};

export const challengeProgressFor = (storage: StorageLike | null) => ({
  read: (today: string = dayKey(new Date())) => readChallengeProgress(storage, today),
  complete: (input: CompletionInput) => recordChallengeCompletion(storage, input),
});
