import { useMemo } from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";

import { fetchAuthorFeed, unwrapApiResult } from "@/lib/bluesky-api";
import type { BlueskyPost } from "@/lib/bluesky-api";
import { useResolvedActor } from "@/hooks/use-resolved-actor";
import { blueskyKeys } from "@/queries/query-keys";
import { surfaceListing } from "@/lib/bluesky-surface";
import type { SurfacePost } from "@/lib/bluesky-surface";
import { readFailure, readState } from "@/lib/read-state";
import type { ReadFailure, ReadStatus } from "@/lib/read-state";
import { REMOTE_GC_TIME, REMOTE_STALE_TIME } from "@/queries/query-client";

export interface BlueskyAuthorFeedState {
  status: ReadStatus;
  items: readonly SurfacePost[];
  hasMore: boolean;
  isLoadingMore: boolean;
  failure: ReadFailure | null;
  nextPageFailure: ReadFailure | null;
  allLoadedPostsRestricted: boolean;
  loadMore: () => void;
  retry: () => void;
}

export const useBlueskyAuthorFeed = (actor: string | null): BlueskyAuthorFeedState => {
  const queryClient = useQueryClient();
  const { handle, identity, resolvedActor } = useResolvedActor(actor);
  const query = useInfiniteQuery({
    queryKey: blueskyKeys.authorFeed(resolvedActor),
    enabled: resolvedActor !== null,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      if (!resolvedActor) throw new Error("Author feed query ran without an actor");
      const cursor = typeof pageParam === "string" ? pageParam : null;
      const page = unwrapApiResult(await fetchAuthorFeed(resolvedActor, cursor, fetch, signal));
      for (const post of page.posts) queryClient.setQueryData(blueskyKeys.post(post.uri), post);
      return page;
    },
    getNextPageParam: (lastPage) => (lastPage.cursor === null ? undefined : lastPage.cursor),
    staleTime: REMOTE_STALE_TIME,
    gcTime: REMOTE_GC_TIME,
    refetchOnMount: false,
  });

  const loaded = useMemo(() => {
    const seen = new Set<string>();
    const result: BlueskyPost[] = [];
    for (const page of query.data?.pages ?? []) {
      for (const post of page.posts) {
        if (seen.has(post.uri)) continue;
        seen.add(post.uri);
        result.push(post);
      }
    }
    return result;
  }, [query.data?.pages]);

  const listing = useMemo(() => surfaceListing(loaded, "accountExplore"), [loaded]);
  const read = readState({
    enabled: actor !== null,
    isPending:
      (handle !== null && identity.isPending) || (resolvedActor !== null && query.isPending),
    isFetching:
      (handle !== null && identity.isFetching) || (resolvedActor !== null && query.isFetching),
    // an error that keeps the loaded pages keeps the feed readable; only a
    // failure without data is the feed's own failure
    isError: identity.isError || (query.isError && !query.data),
    hasData: query.data !== undefined,
    error: identity.isError ? identity.error : query.error,
    errorUpdatedAt: identity.isError ? identity.errorUpdatedAt : query.errorUpdatedAt,
  });
  const ready = read.status === "ready";

  const loadMore = () => {
    if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
  };
  const nextPageFailure =
    ready && query.isFetchNextPageError ? readFailure(query.error, query.errorUpdatedAt) : null;
  const retry = () => {
    if (nextPageFailure) void query.fetchNextPage();
    else if (identity.isError) void identity.refetch();
    else void query.refetch();
  };

  return {
    ...read,
    items: ready ? listing.items : [],
    hasMore: ready && query.hasNextPage,
    isLoadingMore: ready && query.isFetchingNextPage,
    nextPageFailure,
    allLoadedPostsRestricted: ready && listing.allRestricted,
    loadMore,
    retry,
  };
};
