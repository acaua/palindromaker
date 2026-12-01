import { useQuery, useQueryClient } from "@tanstack/react-query";

import { searchQueries, unwrapApiResult } from "@/lib/bluesky-api";
import type { SearchSort } from "@/lib/bluesky-api";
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
  retry: () => void;
}

export const useBlueskySearch = (lang: UiLanguage, sort: SearchSort): BlueskySearchState => {
  const tags = tagsFor(lang);
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: blueskyKeys.search(tags, sort),
    queryFn: async ({ signal }) => {
      const posts = unwrapApiResult(await searchQueries(tags.map(tagQuery), sort, fetch, signal));
      for (const post of posts) queryClient.setQueryData(blueskyKeys.post(post.uri), post);
      return surfaceListing(posts, "hashtagExplore", { tags }).items;
    },
    staleTime: REMOTE_STALE_TIME,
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
    items: read.status === "ready" ? (query.data ?? []) : [],
    retry,
  };
};
