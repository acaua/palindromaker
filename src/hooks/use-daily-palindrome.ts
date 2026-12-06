import { useEffect, useMemo, useState } from "react";

import { useAppEnvironment } from "@/components/app-environment-context";
import type { SurfacePost } from "@/lib/bluesky-surface";
import { dayKey, pickDailyPalindrome, readDailyPick, writeDailyPick } from "@/lib/daily-palindrome";
import type { UiLanguage } from "@/lib/i18n";

// The day's palindrome, remembered in storage so a reload keeps the pick it
// already showed. `now` is injectable so tests can move the calendar; in the
// app the day is a mount-time decision, since reading the clock during render
// is impure (the same rule the UI language follows).
export const useDailyPalindrome = (
  lang: UiLanguage,
  items: readonly SurfacePost[],
  now?: Date,
): SurfacePost | null => {
  const { storage } = useAppEnvironment();
  const [mountedAt] = useState(() => new Date());
  const day = dayKey(now ?? mountedAt);
  const rememberedUri = readDailyPick(storage, day, lang)?.uri;
  const pick = useMemo(
    () => pickDailyPalindrome(items, day, lang, rememberedUri),
    [items, day, lang, rememberedUri],
  );

  useEffect(() => {
    if (!pick || rememberedUri === pick.post.uri) return;
    writeDailyPick(storage, { day, lang, uri: pick.post.uri });
  }, [pick, rememberedUri, storage, day, lang]);

  return pick;
};
