import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import type { ErrorEvent } from "@sentry/react";

import * as Sentry from "@sentry/react";
import {
  captureError,
  initErrorReporting,
  resetErrorReportingForTests,
  scrubEvent,
  scrubText,
  setErrorRoute,
} from "./error-reporting";

vi.mock("@sentry/react", () => ({
  init: vi.fn(),
  captureException: vi.fn(),
  setTag: vi.fn(),
}));

const dsn = "https://public@example.ingest.de.sentry.io/1";

describe("error reporting", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetErrorReportingForTests();
  });

  afterEach(() => {
    resetErrorReportingForTests();
  });

  test("is inert without a DSN", () => {
    expect(initErrorReporting({ dsn: "", enabled: true })).toBe(false);
    captureError(new Error("ignored"), "save");
    expect(Sentry.init).not.toHaveBeenCalled();
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  test("is inert when disabled even with a DSN", () => {
    expect(initErrorReporting({ dsn, enabled: false })).toBe(false);
    expect(Sentry.init).not.toHaveBeenCalled();
  });

  test("loads the SDK lazily and initializes errors only, without tracing or replays", async () => {
    expect(initErrorReporting({ dsn, enabled: true, release: "abc123" })).toBe(true);
    await vi.waitFor(() => expect(Sentry.init).toHaveBeenCalledTimes(1));
    expect(Sentry.init).toHaveBeenCalledWith(
      expect.objectContaining({
        dsn,
        release: "abc123",
        tracesSampleRate: 0,
      }),
    );
  });

  test("scrubs URLs, local document ids and request payloads", () => {
    setErrorRoute("/d/8f14e45f-ceea-467a-9b3a-2d7f6a1e9c11");
    const event = scrubEvent({
      message: "failed at /d/8f14e45f-ceea-467a-9b3a-2d7f6a1e9c11 and #t=secret",
      exception: { values: [{ value: "doc ?doc=abc at://did:plc:abc/app.bsky.feed.post/1" }] },
      request: { url: "https://example.test/d/8f14e45f" },
      user: { id: "local" },
      breadcrumbs: [{ message: "click" }],
      extra: { text: "private" },
      tags: { existing: "yes" },
    });

    expect(event.request).toBeUndefined();
    expect(event.user).toBeUndefined();
    expect(event.breadcrumbs).toBeUndefined();
    expect(event.extra).toBeUndefined();
    expect(event.tags).toEqual({ existing: "yes", route: "/d/:id" });
    expect(event.message).toBe("failed at /d/:id and #t=[redacted]");
    expect(event.exception?.values?.[0]?.value).toBe("doc ?doc=[redacted] at://[redacted]");
  });

  test("scrubText leaves unrelated text alone", () => {
    expect(scrubText("ordinary error")).toBe("ordinary error");
  });

  test("captures at most five distinct events per session", async () => {
    initErrorReporting({ dsn, enabled: true });
    await vi.waitFor(() => expect(Sentry.init).toHaveBeenCalled());
    const options = vi.mocked(Sentry.init).mock.calls[0]?.[0];
    const beforeSend = options?.beforeSend;
    expect(beforeSend).toBeTypeOf("function");

    const make = (value: string) =>
      ({ exception: { values: [{ type: "Error", value }] } }) as unknown as ErrorEvent;

    expect([1, 2, 3, 4, 5].map((n) => beforeSend!(make(`error ${n}`), {}))).not.toContain(null);
    expect(beforeSend!(make("error 6"), {})).toBeNull();
    // a repeat of the first is deduped even though the cap has room
    expect(beforeSend!(make("error 1"), {})).toBeNull();
  });

  test("captures handled safety failures with their source tag", async () => {
    initErrorReporting({ dsn, enabled: true });
    await vi.waitFor(() => expect(Sentry.init).toHaveBeenCalled());
    const error = new Error("save failed");
    captureError(error, "save");
    expect(Sentry.captureException).toHaveBeenCalledWith(error, {
      tags: { source: "save" },
    });
  });

  test("queues errors raised while the SDK chunk is still loading", async () => {
    initErrorReporting({ dsn, enabled: true });
    // before the dynamic import resolves
    const early = new Error("before the chunk loaded");
    captureError(early, "launch");

    await vi.waitFor(() =>
      expect(Sentry.captureException).toHaveBeenCalledWith(early, {
        tags: { source: "launch" },
      }),
    );
  });

  test("keeps the current route tag after initialization", async () => {
    initErrorReporting({ dsn, enabled: true });
    await vi.waitFor(() => expect(Sentry.init).toHaveBeenCalled());
    setErrorRoute("/d/8f14e45f-ceea-467a-9b3a-2d7f6a1e9c11");
    expect(Sentry.setTag).toHaveBeenLastCalledWith("route", "/d/:id");
  });
});
