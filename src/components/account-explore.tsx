import { useMemo } from "react";
import { Link } from "@tanstack/react-router";

import BlueskyPostList from "@/components/bluesky-post-list";
import PageHeading from "@/components/page-heading";
import PostSkeletonGrid from "@/components/post-skeleton-grid";
import { RetryLine, ThrottledRetry } from "@/components/retry-line";
import { useBlueskyAuthorFeed } from "@/hooks/use-bluesky-author-feed";
import { useI18n } from "@/hooks/use-i18n";
import { isDidAccount, normalizeAccount } from "@/lib/bluesky-account";
import { palindromeStats } from "@/lib/bluesky-stats";
import { formatCount, interpolate } from "@/lib/i18n";

const ValidAccountFeed = ({ account }: { account: string }) => {
  const { lang, t } = useI18n();
  const state = useBlueskyAuthorFeed(account);
  const stats = useMemo(() => palindromeStats(state.items), [state.items]);

  if (state.status === "loading") {
    return <PostSkeletonGrid label={t("explore.loading")} itemClassName="h-48" />;
  }
  if (state.status === "idle") {
    return null;
  }
  const failure = state.failure;
  const nextFailure = state.nextPageFailure;
  if (state.status === "failed" && failure) {
    return failure.reason === "rateLimited" ? (
      <ThrottledRetry throttle={failure} onRetry={state.retry} />
    ) : (
      <RetryLine
        message={
          failure.reason === "notFound"
            ? t("account.notFound")
            : failure.reason === "offline"
              ? t("explore.offline")
              : t("explore.error")
        }
        tone="error"
        onRetry={state.retry}
        retryLabel={t("explore.retry")}
      />
    );
  }

  return (
    <>
      {stats.count > 0 && stats.longest !== null && (
        <div className="mb-4 rounded-xl bg-white px-4 py-3 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
          <p className="text-xs font-medium tracking-wide text-gray-500 uppercase">
            {interpolate(t("account.stats"), { count: formatCount(lang, stats.count) })}
          </p>
          <p className="mt-1 line-clamp-2 font-mono text-sm break-words text-gray-900">
            <span className="font-sans text-xs text-gray-500">{t("account.longest")}</span>{" "}
            {stats.longest}
          </p>
        </div>
      )}
      {state.items.length > 0 && (
        <BlueskyPostList items={state.items} showPalindromes linkAuthor={false} />
      )}
      {state.items.length === 0 && (
        <p role="status" className="text-sm text-gray-500">
          {state.allLoadedPostsRestricted
            ? t("account.restricted")
            : state.hasMore
              ? t("account.noneInPage")
              : t("account.empty")}
        </p>
      )}
      {nextFailure?.reason === "rateLimited" && (
        <ThrottledRetry throttle={nextFailure} onRetry={state.retry} />
      )}
      {nextFailure && nextFailure.reason !== "rateLimited" && (
        <RetryLine
          message={t("account.nextError")}
          tone="error"
          onRetry={state.retry}
          retryLabel={t("explore.retry")}
        />
      )}
      {state.hasMore && !nextFailure && (
        <button
          type="button"
          onClick={state.loadMore}
          disabled={state.isLoadingMore}
          className="mx-auto mt-5 block cursor-pointer rounded-lg border border-violet-200 bg-white px-4 py-2 text-sm font-medium text-violet-700 transition hover:bg-violet-50 disabled:cursor-not-allowed disabled:opacity-60 max-md:min-h-11"
        >
          {state.isLoadingMore ? t("account.loadingMore") : t("account.loadOlder")}
        </button>
      )}
    </>
  );
};

export default function AccountExplore({ input }: { input: string }) {
  const { t } = useI18n();
  const account = normalizeAccount(input);

  return (
    <>
      <PageHeading>
        {t("account.heading")}{" "}
        <span className="text-violet-700">
          {account && isDidAccount(account) ? account : `@${account ?? input}`}
        </span>
      </PageHeading>
      <p className="mt-2 max-w-xl text-sm leading-5 text-gray-600 md:mt-3 md:text-base md:leading-6">
        {t("account.hint")}
      </p>
      <div className="mt-5">
        <Link
          to="/explore"
          className="text-sm font-medium text-violet-700 hover:text-violet-900 max-md:inline-flex max-md:min-h-11 max-md:items-center"
        >
          {t("account.back")}
        </Link>
      </div>
      <div className="mt-5">
        {account ? (
          <ValidAccountFeed account={account} />
        ) : (
          <p role="alert" className="text-sm text-red-700">
            {t("account.invalid")}
          </p>
        )}
      </div>
    </>
  );
}
