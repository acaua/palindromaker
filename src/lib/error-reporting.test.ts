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

// the node test project has no window; give the module one for the duration
// of a test so the temporary unhandled-error listeners can be exercised
const withWindow = async (run: (fake: EventTarget) => Promise<void>): Promise<void> => {
  const fake = new EventTarget();
  const host = globalThis as { window?: unknown };
  const previous = host.window;
  host.window = fake;
  try {
    await run(fake);
  } finally {
    if (previous === undefined) delete host.window;
    else host.window = previous;
  }
};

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

  test("loads the SDK at idle and initializes errors only, without tracing or replays", async () => {
    expect(initErrorReporting({ dsn, enabled: true, release: "abc123" })).toBe(true);
    // deferred: the chunk is not requested during startup's synchronous turn
    expect(Sentry.init).not.toHaveBeenCalled();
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

  test("buffers unhandled errors and rejections until the SDK is ready", async () => {
    await withWindow(async (fake) => {
      initErrorReporting({ dsn, enabled: true });
      const early = new Error("early render");
      fake.dispatchEvent(Object.assign(new Event("error"), { error: early }));
      const reason = new Error("early rejection");
      fake.dispatchEvent(Object.assign(new Event("unhandledrejection"), { reason }));

      await vi.waitFor(() => expect(Sentry.init).toHaveBeenCalled());
      expect(Sentry.captureException).toHaveBeenCalledWith(early, {
        tags: { source: "window" },
      });
      expect(Sentry.captureException).toHaveBeenCalledWith(reason, {
        tags: { source: "unhandledrejection" },
      });

      // the temporary listeners are gone once Sentry owns the globals
      const late = new Error("late");
      fake.dispatchEvent(Object.assign(new Event("error"), { error: late }));
      expect(Sentry.captureException).not.toHaveBeenCalledWith(late, expect.anything());
    });
  });

  test("schedules the SDK load through requestIdleCallback when the browser provides it", async () => {
    await withWindow(async (fake) => {
      const idleTasks: Array<() => void> = [];
      const timeouts: Array<number | undefined> = [];
      Object.assign(fake, {
        requestIdleCallback: (task: () => void, options?: { timeout?: number }) => {
          idleTasks.push(task);
          timeouts.push(options?.timeout);
          return 1;
        },
      });

      initErrorReporting({ dsn, enabled: true });

      expect(idleTasks).toHaveLength(1);
      expect(timeouts).toEqual([2000]);
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(Sentry.init).not.toHaveBeenCalled();

      idleTasks[0]!();
      await vi.waitFor(() => expect(Sentry.init).toHaveBeenCalledTimes(1));
    });
  });

  test("a failed chunk load turns reporting off so a later init can retry", async () => {
    vi.resetModules();
    vi.doMock("@/lib/sentry-sdk", () => {
      throw new Error("chunk unavailable");
    });
    try {
      const fresh = await import("./error-reporting");
      expect(fresh.initErrorReporting({ dsn, enabled: true })).toBe(true);
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(fresh.initErrorReporting({ dsn, enabled: true })).toBe(true);
      fresh.resetErrorReportingForTests();
    } finally {
      vi.doUnmock("@/lib/sentry-sdk");
      vi.resetModules();
    }
  });

  test("a stale chunk rejection leaves a newer init's listeners attached", async () => {
    vi.resetModules();
    let attempts = 0;
    const init = vi.fn();
    const captureException = vi.fn();
    const setTag = vi.fn();
    vi.doMock("@/lib/sentry-sdk", () => {
      attempts += 1;
      if (attempts === 1) throw new Error("chunk unavailable");
      return { init, captureException, setTag };
    });
    try {
      await withWindow(async (fake) => {
        const idleTasks: Array<() => void> = [];
        Object.assign(fake, {
          requestIdleCallback: (task: () => void) => {
            idleTasks.push(task);
            return idleTasks.length;
          },
        });
        const fresh = await import("./error-reporting");

        // A starts loading, then a reset + init B supersede it before A's
        // rejected chunk load has settled
        fresh.initErrorReporting({ dsn, enabled: true });
        idleTasks[0]!();
        fresh.resetErrorReportingForTests();
        fresh.initErrorReporting({ dsn, enabled: true });
        await new Promise((resolve) => setTimeout(resolve, 10));

        // B is still loading; its temporary listener must still buffer errors
        const early = new Error("during B load");
        fake.dispatchEvent(Object.assign(new Event("error"), { error: early }));

        idleTasks[1]!();
        await vi.waitFor(() => expect(init).toHaveBeenCalledTimes(1));
        expect(captureException).toHaveBeenCalledWith(early, { tags: { source: "window" } });
        fresh.resetErrorReportingForTests();
      });
    } finally {
      vi.doUnmock("@/lib/sentry-sdk");
      vi.resetModules();
    }
  });

  test("a reset before the idle load keeps the SDK off and detaches the listeners", async () => {
    await withWindow(async (fake) => {
      initErrorReporting({ dsn, enabled: true });
      resetErrorReportingForTests();
      fake.dispatchEvent(Object.assign(new Event("error"), { error: new Error("after reset") }));
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(Sentry.init).not.toHaveBeenCalled();
      expect(Sentry.captureException).not.toHaveBeenCalled();
    });
  });

  test("keeps the current route tag after initialization", async () => {
    initErrorReporting({ dsn, enabled: true });
    await vi.waitFor(() => expect(Sentry.init).toHaveBeenCalled());
    setErrorRoute("/d/8f14e45f-ceea-467a-9b3a-2d7f6a1e9c11");
    expect(Sentry.setTag).toHaveBeenLastCalledWith("route", "/d/:id");
  });
});
