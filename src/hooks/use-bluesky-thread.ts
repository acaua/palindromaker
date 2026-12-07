import { useQuery, useQueryClient } from "@tanstack/react-query";

import { fetchThreadReplies, unwrapApiResult } from "@/lib/bluesky-api";
import type { BlueskyThreadPage } from "@/lib/bluesky-api";
import { blueskyKeys } from "@/queries/query-keys";
import { readState } from "@/lib/read-state";
import type { ReadFailure, ReadStatus } from "@/lib/read-state";
import { REMOTE_GC_TIME, REMOTE_STALE_TIME } from "@/queries/query-client";

export interface BlueskyThreadState {
  status: ReadStatus;
  page: BlueskyThreadPage | null;
  failure: ReadFailure | null;
  retry: () => void;
}

// The replies of one post. `enabled` is the caller's gate (the section only
// asks once it is near the viewport), so a post nobody scrolled to costs no
// request at all; null is the idle input the key builder expects.
export const useBlueskyThread = (uri: string | null, enabled = true): BlueskyThreadState => {
  const queryClient = useQueryClient();
  const active = enabled && uri !== null;
  const query = useQuery({
    queryKey: blueskyKeys.thread(uri),
    enabled: active,
    queryFn: async ({ signal }) => {
      if (uri === null) throw new Error("Thread query ran without a post");
      const page = unwrapApiResult(await fetchThreadReplies(uri, fetch, signal));
      // the replies are posts too: seeding their keys lets opening one of
      // them reuse the payload instead of fetching it again
      for (const reply of page.replies)
        queryClient.setQueryData(blueskyKeys.post(reply.uri), reply);
      return page;
    },
    staleTime: REMOTE_STALE_TIME,
    gcTime: REMOTE_GC_TIME,
  });
  const retry = () => {
    void query.refetch();
  };

  const read = readState({
    enabled: active,
    isPending: query.isPending,
    isFetching: query.isFetching,
    isError: query.isError,
    hasData: query.data !== undefined,
    error: query.error,
    errorUpdatedAt: query.errorUpdatedAt,
  });

  return {
    ...read,
    page: read.status === "ready" ? (query.data ?? null) : null,
    retry,
  };
};
