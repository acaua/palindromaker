import { useQuery, useQueryClient } from "@tanstack/react-query";

import { atUriFor } from "@/lib/bluesky-post";
import type { PostRef } from "@/lib/bluesky-post";
import { fetchPost, unwrapApiResult } from "@/lib/bluesky-api";
import type { BlueskyPost } from "@/lib/bluesky-api";
import { useResolvedActor } from "@/hooks/use-resolved-actor";
import { blueskyKeys } from "@/queries/query-keys";
import { readState } from "@/lib/read-state";
import type { ReadFailure, ReadStatus } from "@/lib/read-state";
import { REMOTE_GC_TIME, REMOTE_STALE_TIME } from "@/queries/query-client";

export interface BlueskyPostState {
  status: ReadStatus;
  post: BlueskyPost | null;
  failure: ReadFailure | null;
  retry: () => void;
}

export const useBlueskyPost = (ref: PostRef | null): BlueskyPostState => {
  const queryClient = useQueryClient();
  const { handle, identity, resolvedActor } = useResolvedActor(
    ref?.kind === "handle" ? ref.handle : null,
  );
  const canonicalUri =
    ref?.kind === "uri"
      ? ref.uri
      : resolvedActor && ref?.kind === "handle"
        ? atUriFor(resolvedActor, ref.rkey)
        : null;
  const query = useQuery({
    queryKey: blueskyKeys.post(canonicalUri),
    enabled: canonicalUri !== null,
    queryFn: async ({ signal }) => {
      if (!canonicalUri) throw new Error("Post query ran without a canonical reference");
      const post = unwrapApiResult(await fetchPost(canonicalUri, fetch, signal));
      queryClient.setQueryData(blueskyKeys.post(post.uri), post);
      return post;
    },
    staleTime: REMOTE_STALE_TIME,
    gcTime: REMOTE_GC_TIME,
  });
  const retry = () => {
    if (identity.isError) void identity.refetch();
    else void query.refetch();
  };

  // a handle reference needs its identity resolved first; the post query is
  // disabled until it is, and a disabled query reports isPending forever
  const read = readState({
    enabled: ref !== null,
    isPending:
      (handle !== null && identity.isPending) || (canonicalUri !== null && query.isPending),
    isFetching:
      (handle !== null && identity.isFetching) || (canonicalUri !== null && query.isFetching),
    isError: identity.isError || query.isError,
    hasData: query.data !== undefined,
    error: identity.isError ? identity.error : query.error,
    errorUpdatedAt: identity.isError ? identity.errorUpdatedAt : query.errorUpdatedAt,
  });

  return {
    ...read,
    post: read.status === "ready" ? (query.data ?? null) : null,
    retry,
  };
};
