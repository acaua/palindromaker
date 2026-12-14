import { useQuery, useQueryClient } from "@tanstack/react-query";

import { BlueskyRequestError, RATE_LIMIT_SECONDS, searchQueries } from "@/lib/bluesky-api";
import type { SearchPartial, SearchSort } from "@/lib/bluesky-api";
import { surfaceListing } from "@/lib/bluesky-surface";
import type { SurfacePost } from "@/lib/bluesky-surface";
import { readState } from "@/lib/read-state";
import type { ReadFailure, ReadStatus } from "@/lib/read-state";
import { blueskyKeys } from "@/queries/query-keys";
import { tagQuery, tagsFor } from "@/lib/bluesky-tags";
import type { UiLanguage } from "@/lib/i18n";
import { REMOTE_GC_TIME, REMOTE_STALE_TIME } from "@/queries/query-client";

export interface BlueskySearchState {
  status: ReadStatus;
  items: readonly SurfacePost[];
  failure: ReadFailure | null;
  // set when some tag spellings failed while others answered: the list is
  // usable but incomplete, and a throttle holds the retry
  partial: SearchPartial | null;
  // how many results moderation withheld, and whether that emptied the
  // considered set; Explore explains both instead of looking like an empty
  // search
  restricted: number;
  allRestricted: boolean;
  retry: () => void;
}

interface SearchData {
  items: SurfacePost[];
  partial: SearchPartial | null;
  restricted: number;
  allRestricted: boolean;
}

export const useBlueskySearch = (lang: UiLanguage, sort: SearchSort): BlueskySearchState => {
  const tags = tagsFor(lang);
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: blueskyKeys.search(tags, sort),
    queryFn: async ({ signal }): Promise<SearchData> => {
      const result = await searchQueries(tags.map(tagQuery), sort, fetch, signal);
      if (!result.ok) throw new BlueskyRequestError(result.reason, result.retryAt);
      const posts = result.value;
      for (const post of posts) queryClient.setQueryData(blueskyKeys.post(post.uri), post);
      const listing = surfaceListing(posts, "hashtagExplore", { tags });
      return {
        items: listing.items,
        partial: result.partial ?? null,
        restricted: listing.restricted,
        allRestricted: listing.allRestricted,
      };
    },
    // a partial answer must not sit in the cache for the full remote window:
    // once the throttle cooldown ends, the next visit re-runs the missing
    // spellings instead of showing the incomplete list for five minutes
    staleTime: (cached) =>
      cached.state.data?.partial ? RATE_LIMIT_SECONDS * 1000 : REMOTE_STALE_TIME,
    gcTime: REMOTE_GC_TIME,
  });
  const retry = () => {
    void query.refetch();
  };

  const read = readState({
    enabled: true,
    isPending: query.isPending,
    isFetching: query.isFetching,
    isError: query.isError,
    hasData: query.data !== undefined,
    error: query.error,
    errorUpdatedAt: query.errorUpdatedAt,
  });

  return {
    ...read,
    items: read.status === "ready" ? (query.data?.items ?? []) : [],
    partial: read.status === "ready" ? (query.data?.partial ?? null) : null,
    restricted: read.status === "ready" ? (query.data?.restricted ?? 0) : 0,
    allRestricted: read.status === "ready" ? (query.data?.allRestricted ?? false) : false,
    retry,
  };
};
