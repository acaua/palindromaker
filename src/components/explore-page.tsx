import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { ChevronDownIcon } from "@heroicons/react/24/outline";

import AccountExplore from "@/components/account-explore";
import AccountForm from "@/components/account-form";
import BlueskyPostCard from "@/components/bluesky-post-card";
import BlueskyPostList from "@/components/bluesky-post-list";
import PageHeading from "@/components/page-heading";
import PostLinkForm from "@/components/post-link-form";
import PostSkeletons, { skeletonClass } from "@/components/post-skeletons";
import ReaderMain from "@/components/reader-main";
import { PartialResults, RetryLine, ThrottledRetry } from "@/components/retry-line";
import { buttonClass, cardClass, segmentedItemClass } from "@/components/ui";
import { useI18n } from "@/hooks/use-i18n";
import { useOpenPost } from "@/hooks/use-open-post";
import { useBlueskySearch } from "@/hooks/use-bluesky-search";
import { useDailyPalindrome } from "@/hooks/use-daily-palindrome";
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
  const [limit, setLimit] = useState(EXPLORE_PAGE_SIZE);
  const [openPanel, setOpenPanel] = useState(false);
  const openPanelId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const focusOnRevealRef = useRef<number | null>(null);
  const sortButtonsRef = useRef<Partial<Record<SearchSort, HTMLButtonElement | null>>>({});
  // the day's pick always reads the top results, whatever the list's sort
  const dailyState = useBlueskySearch(lang, "top");
  const dailyPick = useDailyPalindrome(lang, dailyState.items);
  const pick = dailyState.status === "ready" ? dailyPick : null;
  const state = useBlueskySearch(lang, sort);
  const palindromes = useMemo(
    () => state.items.filter((item) => item.view.palindrome !== null),
    [state.items],
  );
  // the pick already leads the page
  const visible = palindromes.filter((item) => item.post.uri !== pick?.post.uri);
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
    card?.querySelector("a")?.focus();
  }, [limit]);
  const chooseSort = (option: SearchSort) => {
    setSort(option);
    setLimit(EXPLORE_PAGE_SIZE);
  };
  const otherSort: SearchSort = sort === "top" ? "latest" : "top";
  const tryOtherSort = () => {
    chooseSort(otherSort);
    // the button that triggered this can disappear; land focus on the sort it
    // chose instead of dropping it to the body
    sortButtonsRef.current[otherSort]?.focus();
  };
  const openPost = useOpenPost();

  return (
    <>
      <PageHeading>{t("nav.explore")}</PageHeading>
      <p className="mt-1 text-muted">{t("explore.subtitle")}</p>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3">
        <div role="group" aria-label={t("explore.sort")} className="flex flex-wrap">
          {(["top", "latest"] as const).map((option) => (
            <button
              key={option}
              ref={(button) => {
                sortButtonsRef.current[option] = button;
              }}
              type="button"
              aria-pressed={sort === option}
              onClick={() => chooseSort(option)}
              className={segmentedItemClass(sort === option)}
            >
              {option === "top" ? t("explore.sortTop") : t("explore.sortRecent")}
            </button>
          ))}
        </div>
        {/* Opening one post or account is secondary to the feed itself, so its
            forms stay closed until asked for. */}
        <button
          type="button"
          aria-expanded={openPanel}
          aria-controls={openPanelId}
          onClick={() => setOpenPanel((value) => !value)}
          className={`text-left ${buttonClass({ variant: "link", size: "sm" })}`}
        >
          {t("explore.openPanel")}
          <ChevronDownIcon
            aria-hidden="true"
            className={`h-4 w-4 transition ${openPanel ? "rotate-180" : ""}`}
          />
        </button>
      </div>
      <div id={openPanelId} hidden={!openPanel} className={`mt-2 p-5 ${cardClass}`}>
        <PostLinkForm onSubmitUrl={openPost} />
        <div aria-hidden="true" className="my-4 h-px bg-page" />
        <AccountForm
          onSubmitAccount={(account) => {
            void navigate({ to: "/explore", search: { account } });
          }}
        />
      </div>

      {state.status === "ready" && state.items.length > 0 && state.restricted > 0 && (
        <p className="mt-2 px-1.5 text-sm text-muted">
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

      {dailyState.status === "loading" && (
        <section aria-hidden="true" className={`mt-3 ${skeletonClass}`} />
      )}
      {pick && (
        <div className="mt-3">
          <BlueskyPostCard item={pick} title={{ id: "daily-palindrome", text: t("daily.title") }} />
        </div>
      )}

      <div className="mt-3" ref={listRef}>
        {state.status === "loading" && <PostSkeletons label={t("explore.loading")} />}

        {state.status === "ready" && state.items.length === 0 && (
          <p role="status" className="text-sm text-muted">
            {t(state.allRestricted ? "explore.allHidden" : "explore.empty")}
          </p>
        )}

        {state.status === "ready" && state.items.length > 0 && palindromes.length === 0 && (
          <div className="px-1.5 text-sm text-muted">
            <p role="status">{t("explore.noPalindromes")}</p>
            <button
              type="button"
              onClick={tryOtherSort}
              className={`mt-1 -ml-3 ${buttonClass({ variant: "link", size: "sm" })}`}
            >
              {t(sort === "top" ? "explore.tryRecent" : "explore.tryTop")}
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
