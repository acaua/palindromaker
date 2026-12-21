import { Link } from "@tanstack/react-router";

import type { BlueskySearchState } from "@/hooks/use-bluesky-search";
import { useDailyPalindrome } from "@/hooks/use-daily-palindrome";
import { eyebrowClass } from "@/components/ui";
import { useI18n } from "@/hooks/use-i18n";
import { postHash } from "@/lib/bluesky-post";

const DAILY_SLOT_CLASSES =
  "flex min-h-[11.625rem] flex-col rounded-xl border border-emerald-200 p-4 md:min-h-[9.375rem]";

// The slot is reserved while the search is loading: the card appears above
// the filters and list, so a placeholder of the same height keeps the page
// from shifting when the results land.
export function DailyPalindromeSkeleton() {
  return (
    <section
      aria-hidden="true"
      className={`${DAILY_SLOT_CLASSES} mt-4 animate-pulse bg-emerald-50/60 md:mt-5`}
    >
      <div className="h-4 w-28 rounded bg-emerald-200/70" />
      <div className="mt-2 h-[4.5rem] rounded bg-emerald-200/60 md:h-12" />
      <div className="mt-auto flex items-center justify-between gap-2 pt-3">
        <div className="h-4 w-24 rounded bg-emerald-200/70" />
        <div className="h-11 w-24 rounded-lg bg-emerald-200/60 md:h-8" />
      </div>
    </section>
  );
}

// The day's pick from the top results. It renders nothing while the search
// is pending or failed, so it never duplicates the list's own status line.
export default function DailyPalindrome({ state }: { state: BlueskySearchState }) {
  const { lang, t } = useI18n();
  const pick = useDailyPalindrome(lang, state.items);
  if (state.status !== "ready" || !pick) return null;
  const palindrome = pick.view.palindrome;
  if (palindrome === null) return null;

  return (
    <section
      aria-labelledby="daily-palindrome"
      className={`${DAILY_SLOT_CLASSES} mt-4 bg-emerald-50 md:mt-5`}
    >
      <h2 id="daily-palindrome" className={`${eyebrowClass} text-emerald-800`}>
        {t("daily.title")}
      </h2>
      <p className="mt-2 font-mono text-sm leading-6 break-words text-emerald-950 md:text-base">
        {palindrome}
      </p>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3">
        <p className="min-w-0 truncate text-xs text-emerald-900">
          {pick.post.author.displayName ?? `@${pick.post.author.handle}`}
        </p>
        <Link
          to="/p"
          hash={postHash(pick.post.uri)}
          className="inline-flex items-center rounded-lg px-2 py-1.5 text-sm font-medium text-emerald-800 transition hover:bg-emerald-100 max-md:min-h-11"
        >
          {t("daily.open")}
        </Link>
      </div>
    </section>
  );
}
