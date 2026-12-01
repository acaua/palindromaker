import { describe, expect, test } from "vite-plus/test";

import { BlueskyRequestError, RATE_LIMIT_SECONDS } from "@/lib/bluesky-api";
import { readFailure, readState } from "@/lib/read-state";
import type { ReadFlags } from "@/lib/read-state";

const flags = (overrides: Partial<ReadFlags> = {}): ReadFlags => ({
  enabled: true,
  isPending: false,
  isFetching: false,
  isError: false,
  hasData: true,
  error: null,
  errorUpdatedAt: 0,
  ...overrides,
});

describe("readFailure", () => {
  test("keeps the transport's failure reasons", () => {
    expect(readFailure(new BlueskyRequestError("notFound"), 0)).toEqual({ reason: "notFound" });
    expect(readFailure(new BlueskyRequestError("badRequest"), 0)).toEqual({ reason: "badRequest" });
    expect(readFailure(new BlueskyRequestError("error"), 0)).toEqual({ reason: "error" });
  });

  test("a rate limit always carries a cooldown and a deadline", () => {
    expect(readFailure(new BlueskyRequestError("rateLimited", 5_000), 1_000)).toEqual({
      reason: "rateLimited",
      cooldownSeconds: RATE_LIMIT_SECONDS,
      retryAt: 5_000,
    });
  });

  test("a missing deadline is derived from when the error appeared", () => {
    expect(readFailure(new BlueskyRequestError("rateLimited"), 1_000)).toEqual({
      reason: "rateLimited",
      cooldownSeconds: RATE_LIMIT_SECONDS,
      retryAt: 1_000 + RATE_LIMIT_SECONDS * 1000,
    });
  });

  test("anything that is not a transport failure is a plain error", () => {
    expect(readFailure(new Error("boom"), 0)).toEqual({ reason: "error" });
    expect(readFailure(undefined, 0)).toEqual({ reason: "error" });
  });
});

describe("readState", () => {
  test("a disabled read is idle, not loading", () => {
    expect(readState(flags({ enabled: false, isPending: true, hasData: false }))).toEqual({
      status: "idle",
      failure: null,
    });
  });

  test("pending or dataless reads are loading", () => {
    expect(readState(flags({ isPending: true, hasData: false })).status).toBe("loading");
    expect(readState(flags({ hasData: false })).status).toBe("loading");
  });

  test("a settled read with data is ready", () => {
    expect(readState(flags())).toEqual({ status: "ready", failure: null });
  });

  test("an error is a failure carrying its reason", () => {
    expect(
      readState(
        flags({
          isError: true,
          hasData: false,
          error: new BlueskyRequestError("notFound"),
        }),
      ),
    ).toEqual({ status: "failed", failure: { reason: "notFound" } });
  });

  test("a retry in flight is loading again, not still failed", () => {
    expect(
      readState(
        flags({
          isError: true,
          isFetching: true,
          hasData: false,
          error: new BlueskyRequestError("error"),
        }),
      ),
    ).toEqual({ status: "loading", failure: null });
  });
});
