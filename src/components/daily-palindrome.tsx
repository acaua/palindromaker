import { Link } from "@tanstack/react-router";

import type { BlueskySearchState } from "@/hooks/use-bluesky-search";
import { useDailyPalindrome } from "@/hooks/use-daily-palindrome";
import { useI18n } from "@/hooks/use-i18n";
import { postHash } from "@/lib/bluesky-post";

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
      className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 md:mt-5"
    >
      <h2
        id="daily-palindrome"
        className="text-xs font-semibold tracking-wide text-emerald-800 uppercase"
      >
        {t("daily.title")}
      </h2>
      <p className="mt-2 font-mono text-sm leading-6 break-words text-emerald-950 md:text-base">
        {palindrome}
      </p>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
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
