import { fireEvent } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import type { Mock } from "vite-plus/test";

type CountVars = { path: string; title?: string; event?: boolean };

const SITE_URL = "https://code.example.com/count";

// the injected count script
const script = () => document.querySelector<HTMLScriptElement>("script[data-goatcounter]");

// the module holds per-load state (enabled, last counted path, pending
// path), so every test re-imports it fresh
const fresh = async () => {
  vi.resetModules();
  return import("@/lib/goatcounter");
};

describe("goatcounter", () => {
  let count: Mock<(vars: CountVars) => void>;

  beforeEach(() => {
    document.head.replaceChildren();
    delete window.goatcounter;
    count = vi.fn<(vars: CountVars) => void>();
    // initGoatcounter's default reads the env: a developer's .env.local
    // (see .env.local.example) must not leak into these tests
    vi.stubEnv("VITE_GOATCOUNTER_URL", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  test("injects the count script once, with counting left to the app", async () => {
    const { initGoatcounter } = await fresh();
    initGoatcounter(SITE_URL);
    initGoatcounter(SITE_URL);

    const added = script();
    expect(added?.getAttribute("data-goatcounter")).toBe(SITE_URL);
    expect(added?.src).toContain("gc.zgo.at/count.js");
    // the script must not count the initial pageview by itself
    expect(window.goatcounter?.no_onload).toBe(true);
  });

  test("counts nothing when the app runs without a site code", async () => {
    const { initGoatcounter, countRoute } = await fresh();
    initGoatcounter(undefined);
    countRoute("/about");

    expect(script()).toBeNull();
    expect(window.goatcounter).toBeUndefined();
  });

  test("counts each route once, repeats skipped", async () => {
    const { initGoatcounter, countRoute } = await fresh();
    initGoatcounter(SITE_URL);
    window.goatcounter!.count = count;

    countRoute("/about");
    countRoute("/about");
    countRoute("/saved");
    countRoute("/about");

    expect(count.mock.calls.map((call) => call[0])).toEqual([
      { path: "/about", title: "" },
      { path: "/saved", title: "" },
      { path: "/about", title: "" },
    ]);
  });

  test("does not count the root launcher, only the document route it hands off to", async () => {
    const { initGoatcounter, countRoute } = await fresh();
    initGoatcounter(SITE_URL);
    window.goatcounter!.count = count;

    countRoute("/");
    countRoute("/d/8f14e45f-ceea-467a-9b3a-2d7f6a1e9c11");

    expect(count.mock.calls.map((call) => call[0])).toEqual([{ path: "/d/:id", title: "" }]);
  });

  test("never sends a local document id to analytics", async () => {
    const { initGoatcounter, countRoute } = await fresh();
    initGoatcounter(SITE_URL);
    window.goatcounter!.count = count;

    countRoute("/d/8f14e45f-ceea-467a-9b3a-2d7f6a1e9c11");

    expect(count.mock.calls.map((call) => call[0])).toEqual([{ path: "/d/:id", title: "" }]);
  });

  test("navigations that beat the script load are flushed in order on load", async () => {
    const { initGoatcounter, countRoute } = await fresh();
    initGoatcounter(SITE_URL);
    countRoute("/early");
    countRoute("/late");
    expect(count).not.toHaveBeenCalled();

    // the script arrives and defines count(); its load event flushes the
    // counts queued while it was still loading
    window.goatcounter!.count = count;
    fireEvent.load(script()!);

    expect(count.mock.calls.map((call) => call[0])).toEqual([
      { path: "/early", title: "" },
      { path: "/late", title: "" },
    ]);
  });

  test("counts named feature events without touching the pageview dedupe", async () => {
    const { initGoatcounter, countRoute, countEvent } = await fresh();
    initGoatcounter(SITE_URL);
    window.goatcounter!.count = count;

    countRoute("/about");
    countEvent("favorite");
    countEvent("share-link");
    countRoute("/about");

    expect(count.mock.calls.map((call) => call[0])).toEqual([
      { path: "/about", title: "" },
      { path: "event/favorite", title: "Favorite", event: true },
      { path: "event/share-link", title: "Share: copy link", event: true },
    ]);
  });

  test("events queued before the script loads flush after the payload wrapper", async () => {
    const { initGoatcounter, countEvent } = await fresh();
    initGoatcounter(SITE_URL);
    countEvent("finder-insert");
    const sent: unknown[] = [];
    window.goatcounter!.get_data = (vars) => ({
      p: vars.path,
      t: vars.title,
      e: vars.event,
      q: "?doc=local-document-id",
      r: "https://palindromaker.acaua.dev/p?doc=local-document-id",
    });
    window.goatcounter!.count = (vars) => {
      sent.push(window.goatcounter!.get_data!(vars));
    };

    fireEvent.load(script()!);

    expect(sent).toEqual([
      {
        p: "event/finder-insert",
        t: "Finder insert",
        e: true,
        r: "https://palindromaker.acaua.dev",
      },
    ]);
    expect(JSON.stringify(sent)).not.toContain("local-document-id");
  });

  test("counts no feature events when the app runs without a site code", async () => {
    const { initGoatcounter, countEvent } = await fresh();
    initGoatcounter(undefined);
    countEvent("favorite");

    expect(script()).toBeNull();
    expect(window.goatcounter).toBeUndefined();
  });

  test("drops the query string from count.js payloads, including queued routes", async () => {
    const { initGoatcounter, countRoute } = await fresh();
    initGoatcounter(SITE_URL);
    countRoute("/p");
    const sent: unknown[] = [];
    // count.js's own count() builds the request through get_data()
    window.goatcounter!.get_data = (vars) => ({
      p: vars.path,
      t: document.title,
      q: "?doc=local-document-id",
      s: 1280,
    });
    window.goatcounter!.count = (vars) => {
      sent.push(window.goatcounter!.get_data!(vars));
    };

    fireEvent.load(script()!);

    expect(sent).toEqual([{ p: "/p", t: document.title, s: 1280 }]);
    expect(JSON.stringify(sent)).not.toContain("local-document-id");
  });

  test("keeps only the origin of a referrer and drops an invalid one", async () => {
    const { initGoatcounter } = await fresh();
    initGoatcounter(SITE_URL);
    window.goatcounter!.get_data = (vars) => ({
      p: vars.path,
      r: vars.path === "/bad" ? "not a url" : "https://palindromaker.acaua.dev/p?doc=local-id",
      q: "?doc=local-id",
      s: 1280,
    });

    fireEvent.load(script()!);

    const getData = window.goatcounter!.get_data!;
    expect(getData({ path: "/p" })).toEqual({
      p: "/p",
      r: "https://palindromaker.acaua.dev",
      s: 1280,
    });
    expect(getData({ path: "/bad" })).toEqual({ p: "/bad", s: 1280 });
  });
});
