import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { ChevronDownIcon } from "@heroicons/react/24/outline";

import AccountExplore from "@/components/account-explore";
import AccountForm from "@/components/account-form";
import BlueskyPostList from "@/components/bluesky-post-list";
import DailyPalindrome, { DailyPalindromeSkeleton } from "@/components/daily-palindrome";
import PageHeading from "@/components/page-heading";
import PostLinkForm from "@/components/post-link-form";
import PostSkeletonGrid from "@/components/post-skeleton-grid";
import ReaderMain from "@/components/reader-main";
import { PartialResults, RetryLine, ThrottledRetry } from "@/components/retry-line";
import { buttonClass, cardClass, segmentedItemClass, segmentedTrackClass } from "@/components/ui";
import { useI18n } from "@/hooks/use-i18n";
import { useOpenPost } from "@/hooks/use-open-post";
import { useBlueskySearch } from "@/hooks/use-bluesky-search";
import type { SearchSort } from "@/lib/bluesky-api";
import { formatCount, interpolate } from "@/lib/i18n";
import { resetPageView } from "@/lib/page-focus";

// the search can return up to 100 posts; rendering a first page keeps the
// initial DOM and style/layout work small on phones, with Show more for the rest
const EXPLORE_PAGE_SIZE = 24;

const ExploreSearchMode = () => {
  const { lang, t } = useI18n();
  const navigate = useNavigate();
  const [sort, setSort] = useState<SearchSort>("top");
  const [palindromeOnly, setPalindromeOnly] = useState(true);
  const [limit, setLimit] = useState(EXPLORE_PAGE_SIZE);
  const listRef = useRef<HTMLDivElement>(null);
  const focusOnRevealRef = useRef<number | null>(null);
  // the daily pick always reads the top results, whatever the list's sort
  const dailyState = useBlueskySearch(lang, "top");
  const state = useBlueskySearch(lang, sort);
  const palindromes = useMemo(
    () => state.items.filter((item) => item.view.palindrome !== null),
    [state.items],
  );
  const visible = palindromeOnly ? palindromes : state.items;
  const shown = visible.slice(0, limit);
  const remaining = visible.length - shown.length;
  const showMore = () => {
    const next = Math.min(limit + EXPLORE_PAGE_SIZE, visible.length);
    // when the last batch is revealed the button disappears; land focus on
    // the first new post instead of dropping it to the body
    if (next >= visible.length) focusOnRevealRef.current = limit;
    setLimit(next);
  };
  useEffect(() => {
    const index = focusOnRevealRef.current;
    if (index === null) return;
    focusOnRevealRef.current = null;
    const card = listRef.current?.querySelectorAll("li")[index];
    (card?.querySelector<HTMLElement>('a[href^="/p"]') ?? card?.querySelector("a"))?.focus();
  }, [limit]);
  const chooseFilter = (option: boolean) => {
    setPalindromeOnly(option);
    setLimit(EXPLORE_PAGE_SIZE);
  };
  const chooseSort = (option: SearchSort) => {
    setSort(option);
    setLimit(EXPLORE_PAGE_SIZE);
  };
  const allFilterRef = useRef<HTMLButtonElement>(null);
  const showAll = () => {
    setPalindromeOnly(false);
    setLimit(EXPLORE_PAGE_SIZE);
    // the button that triggered this disappears; land focus on the
    // equivalent filter toggle instead of dropping it to the body
    allFilterRef.current?.focus();
  };
  const openPost = useOpenPost();

  return (
    <>
      <PageHeading>{t("nav.explore")}</PageHeading>
      <p className="mt-2 max-w-xl text-sm leading-5 text-muted md:mt-3 md:text-base md:leading-6">
        {t("explore.subtitle")}
      </p>

      {/* Opening one post or account is secondary to the feed itself, so it
          stays one compact disclosure above the list instead of pushing the
          first post below the fold on a phone. */}
      <details className="group mt-3">
        <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-sm font-medium text-second hover:text-main max-md:min-h-11 [&::-webkit-details-marker]:hidden">
          {t("explore.openPanel")}
          <ChevronDownIcon
            aria-hidden="true"
            className="h-4 w-4 transition group-open:rotate-180"
          />
        </summary>
        <div className={`mt-2 p-4 ${cardClass}`}>
          <PostLinkForm onSubmitUrl={openPost} />
          <div aria-hidden="true" className="my-4 h-px bg-page" />
          <AccountForm
            onSubmitAccount={(account) => {
              void navigate({ to: "/explore", search: { account } });
            }}
          />
        </div>
      </details>

      {dailyState.status === "loading" ? (
        <DailyPalindromeSkeleton />
      ) : (
        <DailyPalindrome state={dailyState} />
      )}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label={t("explore.filter")}
          className={`inline-flex ${segmentedTrackClass("page")}`}
        >
          {([false, true] as const).map((option) => (
            <button
              key={String(option)}
              ref={option ? undefined : allFilterRef}
              type="button"
              aria-pressed={palindromeOnly === option}
              onClick={() => chooseFilter(option)}
              className={segmentedItemClass(palindromeOnly === option)}
            >
              {option ? t("explore.filterPalindrome") : t("explore.filterAll")}
            </button>
          ))}
        </div>
        <div
          role="group"
          aria-label={t("explore.sort")}
          className={`inline-flex ${segmentedTrackClass("page")}`}
        >
          {(["top", "latest"] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={sort === option}
              onClick={() => chooseSort(option)}
              className={segmentedItemClass(sort === option)}
            >
              {option === "top" ? t("explore.sortTop") : t("explore.sortRecent")}
            </button>
          ))}
        </div>
      </div>

      {state.status === "ready" && state.items.length > 0 && (
        <p className="mt-2 text-sm text-muted">
          {interpolate(t("explore.contents"), {
            palindromes: formatCount(lang, palindromes.length),
            total: formatCount(lang, state.items.length),
          })}
        </p>
      )}

      {state.status === "ready" && state.items.length > 0 && state.restricted > 0 && (
        <p className="mt-1 text-xs text-muted">
          {interpolate(t(state.restricted === 1 ? "explore.hiddenOne" : "explore.hiddenMany"), {
            count: formatCount(lang, state.restricted),
          })}
        </p>
      )}

      {state.status === "ready" && state.partial && (
        <div className="mt-3">
          <PartialResults partial={state.partial} onRetry={state.retry} />
        </div>
      )}

      <div className="mt-4" ref={listRef}>
        {state.status === "loading" && (
          <PostSkeletonGrid label={t("explore.loading")} itemClassName="h-36" />
        )}

        {state.status === "ready" && state.items.length === 0 && (
          <p role="status" className="text-sm text-muted">
            {t(state.allRestricted ? "explore.allHidden" : "explore.empty")}
          </p>
        )}

        {state.status === "ready" && state.items.length > 0 && visible.length === 0 && (
          <div className="text-sm text-muted">
            <p role="status">{t("explore.noPalindromes")}</p>
            <button
              type="button"
              onClick={showAll}
              className={`mt-1 ${buttonClass({ variant: "link", size: "sm" })}`}
            >
              {t("explore.showAll")}
            </button>
          </div>
        )}

        {state.status === "ready" && visible.length > 0 && <BlueskyPostList items={shown} />}

        {state.status === "ready" && remaining > 0 && (
          <div className="mt-4 flex justify-center">
            <button
              type="button"
              onClick={showMore}
              className={buttonClass({ variant: "secondary", size: "sm" })}
            >
              {t("explore.showMore")}
            </button>
          </div>
        )}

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
