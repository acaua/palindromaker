import { BlueskyRequestError, RATE_LIMIT_SECONDS } from "@/lib/bluesky-api";
import type { ApiFailureReason } from "@/lib/bluesky-api";
import type { ThrottleInfo } from "@/lib/throttle";

// The one state a remote read can be in, and the one shape its failure takes.
// Every hook used to map TanStack Query's flags to its own status union and
// its own failure table, so the same transport failure read differently on
// each surface ("notFound" here, "error" there). The vocabulary lives here;
// the wording each surface shows still lives with that surface.
export type ReadStatus = "idle" | "loading" | "ready" | "failed";

export type ReadFailure =
  | { reason: Exclude<ApiFailureReason, "rateLimited"> }
  | ({ reason: "rateLimited" } & ThrottleInfo);

export interface ReadState {
  status: ReadStatus;
  failure: ReadFailure | null;
}

// a rate limit always carries the cooldown the UI holds; when the transport
// did not remember the deadline, it is derived from when the error appeared
export const readFailure = (error: unknown, errorUpdatedAt: number): ReadFailure => {
  if (!(error instanceof BlueskyRequestError)) return { reason: "error" };
  if (error.reason === "rateLimited") {
    return {
      reason: "rateLimited",
      cooldownSeconds: RATE_LIMIT_SECONDS,
      retryAt: error.retryAt ?? errorUpdatedAt + RATE_LIMIT_SECONDS * 1000,
    };
  }
  return { reason: error.reason };
};

const IDLE: ReadState = { status: "idle", failure: null };
const LOADING: ReadState = { status: "loading", failure: null };
const READY: ReadState = { status: "ready", failure: null };

export interface ReadFlags {
  // a disabled query is not loading: it is waiting for its input
  enabled: boolean;
  isPending: boolean;
  isFetching: boolean;
  isError: boolean;
  hasData: boolean;
  error: unknown;
  // when the error was observed; the base for a synthesized throttle deadline
  errorUpdatedAt: number;
}

export const readState = (flags: ReadFlags): ReadState => {
  if (!flags.enabled) return IDLE;
  // a retry in flight is loading again, not still failed
  if (flags.isError && flags.isFetching) return LOADING;
  if (flags.isError) {
    return { status: "failed", failure: readFailure(flags.error, flags.errorUpdatedAt) };
  }
  if (flags.isPending || !flags.hasData) return LOADING;
  return READY;
};
