import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";

import AccountExplore from "@/components/account-explore";
import AccountForm from "@/components/account-form";
import BlueskyPostList from "@/components/bluesky-post-list";
import DailyPalindrome from "@/components/daily-palindrome";
import PageHeading from "@/components/page-heading";
import PostLinkForm from "@/components/post-link-form";
import PostSkeletonGrid from "@/components/post-skeleton-grid";
import ReaderMain from "@/components/reader-main";
import { RetryLine, ThrottledRetry } from "@/components/retry-line";
import { useI18n } from "@/hooks/use-i18n";
import { useOpenPost } from "@/hooks/use-open-post";
import { useBlueskySearch } from "@/hooks/use-bluesky-search";
import type { SearchSort } from "@/lib/bluesky-api";
import { formatCount, interpolate } from "@/lib/i18n";
import { resetPageView } from "@/lib/page-focus";

const ExploreSearchMode = () => {
  const { lang, t } = useI18n();
  const navigate = useNavigate();
  const [sort, setSort] = useState<SearchSort>("top");
  const [palindromeOnly, setPalindromeOnly] = useState(true);
  // the daily pick always reads the top results, whatever the list's sort
  const dailyState = useBlueskySearch(lang, "top");
  const state = useBlueskySearch(lang, sort);
  const palindromes = useMemo(
    () => state.items.filter((item) => item.view.palindrome !== null),
    [state.items],
  );
  const visible = palindromeOnly ? palindromes : state.items;
  const allFilterRef = useRef<HTMLButtonElement>(null);
  const showAll = () => {
    setPalindromeOnly(false);
    // the button that triggered this disappears; land focus on the
    // equivalent filter toggle instead of dropping it to the body
    allFilterRef.current?.focus();
  };
  const openPost = useOpenPost();

  return (
    <>
      <PageHeading>{t("explore.title")}</PageHeading>
      <p className="mt-2 max-w-xl text-sm leading-5 text-gray-600 md:mt-3 md:text-base md:leading-6">
        {t("explore.hint")}
      </p>

      <div className="mt-5 rounded-xl bg-white p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)] md:mt-6">
        <PostLinkForm onSubmitUrl={openPost} />
      </div>
      <div className="mt-4 rounded-xl bg-white p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)] md:mt-5">
        <AccountForm
          onSubmitAccount={(account) => {
            void navigate({ to: "/explore", search: { account } });
          }}
        />
      </div>

      <DailyPalindrome state={dailyState} />

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label={t("explore.filter")}
          className="inline-flex rounded-lg bg-white p-0.5 shadow-[0_1px_3px_rgba(0,0,0,0.06)]"
        >
          {([false, true] as const).map((option) => (
            <button
              key={String(option)}
              ref={option ? undefined : allFilterRef}
              type="button"
              aria-pressed={palindromeOnly === option}
              onClick={() => setPalindromeOnly(option)}
              className={`cursor-pointer rounded-md px-3 py-2 text-sm font-medium transition max-md:min-h-11 ${
                palindromeOnly === option
                  ? "bg-violet-600 text-white"
                  : "text-gray-700 hover:bg-gray-100"
              }`}
            >
              {option ? t("explore.filterPalindrome") : t("explore.filterAll")}
            </button>
          ))}
        </div>
        <div
          role="group"
          aria-label={t("explore.sort")}
          className="inline-flex rounded-lg bg-white p-0.5 shadow-[0_1px_3px_rgba(0,0,0,0.06)]"
        >
          {(["top", "latest"] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={sort === option}
              onClick={() => setSort(option)}
              className={`cursor-pointer rounded-md px-4 py-2 text-sm font-medium transition max-md:min-h-11 ${
                sort === option ? "bg-violet-600 text-white" : "text-gray-700 hover:bg-gray-100"
              }`}
            >
              {option === "top" ? t("explore.sortTop") : t("explore.sortRecent")}
            </button>
          ))}
        </div>
      </div>

      {state.status === "ready" && state.items.length > 0 && (
        <p className="mt-2 text-sm text-gray-600">
          {interpolate(t("explore.contents"), {
            palindromes: formatCount(lang, palindromes.length),
            total: formatCount(lang, state.items.length),
          })}
        </p>
      )}

      <div className="mt-4">
        {state.status === "loading" && (
          <PostSkeletonGrid
            label={t("explore.loading")}
            itemClassName="h-36 shadow-[0_1px_3px_rgba(0,0,0,0.06)]"
          />
        )}

        {state.status === "ready" && state.items.length === 0 && (
          <p role="status" className="text-sm text-gray-500">
            {t("explore.empty")}
          </p>
        )}

        {state.status === "ready" && state.items.length > 0 && visible.length === 0 && (
          <div className="text-sm text-gray-500">
            <p role="status">{t("explore.noPalindromes")}</p>
            <button
              type="button"
              onClick={showAll}
              className="mt-1 inline-flex items-center cursor-pointer font-medium text-violet-700 hover:text-violet-900 max-md:min-h-11"
            >
              {t("explore.showAll")}
            </button>
          </div>
        )}

        {state.status === "ready" && visible.length > 0 && <BlueskyPostList items={visible} />}

        {state.failure?.reason === "rateLimited" && (
          <ThrottledRetry throttle={state.failure} onRetry={state.retry} />
        )}

        {state.failure && state.failure.reason !== "rateLimited" && (
          <RetryLine
            message={
              state.failure.reason === "badRequest"
                ? t("explore.badRequest")
                : state.failure.reason === "offline"
                  ? t("explore.offline")
                  : t("explore.error")
            }
            tone="error"
            onRetry={state.retry}
            retryLabel={t("explore.retry")}
          />
        )}
      </div>
    </>
  );
};

export default function ExplorePage() {
  const { account } = useSearch({ from: "/explore" });
  const accountRef = useRef(account);
  useEffect(() => {
    if (accountRef.current === account) return;
    accountRef.current = account;
    resetPageView();
  }, [account]);

  return (
    <ReaderMain>
      <div className="mx-auto w-full max-w-3xl">
        {account !== undefined ? <AccountExplore input={account} /> : <ExploreSearchMode />}
      </div>
    </ReaderMain>
  );
}
