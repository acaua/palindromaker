import type { SurfacePost } from "@/lib/bluesky-surface";
import { UI_LANGUAGES } from "@/lib/i18n";
import type { UiLanguage } from "@/lib/i18n";
import { letterCountOf } from "@/lib/letters";
import { dayKey } from "@/lib/local-day";
import { readJson } from "@/lib/storage";
import type { StorageLike } from "@/lib/storage";

export { dayKey };

export const DAILY_STORAGE_KEY = "palindromaker:daily:v1";

// The pick leads the page, so it is a phrase someone built: a lone word
// ("Noon", "Reviver") stays in the list below.
export const MIN_DAILY_LETTERS = 8;

export interface DailyPick {
  day: string;
  lang: UiLanguage;
  uri: string;
}

// FNV-1a: the same day and language always land on the same index.
const hash = (value: string): number => {
  let result = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 0x01000193) >>> 0;
  }
  return result >>> 0;
};

// The day's pick: a post with a long enough palindrome, chosen
// deterministically from the current results. Sorting by URI first makes the choice independent of
// the order the search returned, and a remembered URI (the pick already
// shown today) wins while it is still among the candidates.
export const pickDailyPalindrome = (
  items: readonly SurfacePost[],
  day: string,
  lang: UiLanguage,
  rememberedUri?: string,
): SurfacePost | null => {
  const candidates = items
    .filter((item) => letterCountOf(item.view.palindrome ?? "") >= MIN_DAILY_LETTERS)
    .sort((left, right) =>
      left.post.uri < right.post.uri ? -1 : left.post.uri > right.post.uri ? 1 : 0,
    );
  if (candidates.length === 0) return null;
  if (rememberedUri !== undefined) {
    const remembered = candidates.find((item) => item.post.uri === rememberedUri);
    if (remembered) return remembered;
  }
  return candidates[hash(`${day}|${lang}`) % candidates.length] ?? null;
};

const isUiLanguage = (value: unknown): value is UiLanguage =>
  typeof value === "string" && (UI_LANGUAGES as readonly string[]).includes(value);

// The remembered pick, only when it belongs to the requested day and
// language; anything else is null and the picker starts over.
export const readDailyPick = (
  storage: Pick<Storage, "getItem"> | null,
  day: string,
  lang: UiLanguage,
): DailyPick | null => {
  const parsed = readJson(storage, DAILY_STORAGE_KEY);
  if (typeof parsed !== "object" || parsed === null) return null;
  const {
    day: storedDay,
    lang: storedLang,
    uri,
  } = parsed as {
    day?: unknown;
    lang?: unknown;
    uri?: unknown;
  };
  if (storedDay !== day || storedLang !== lang) return null;
  if (!isUiLanguage(storedLang) || typeof uri !== "string" || uri === "") return null;
  return { day: storedDay, lang: storedLang, uri };
};

export const writeDailyPick = (storage: StorageLike | null, pick: DailyPick): void => {
  if (!storage) return;
  try {
    storage.setItem(DAILY_STORAGE_KEY, JSON.stringify(pick));
  } catch {
    // a blocked or full store just loses the memory; the pick still renders
  }
};
