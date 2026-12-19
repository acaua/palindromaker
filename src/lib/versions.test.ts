import { describe, expect, test } from "vite-plus/test";

import {
  MAX_PINNED,
  MAX_VERSIONS,
  MAX_VERSION_BYTES,
  MAX_VERSION_TEXT,
  appendVersion,
  emptyVersions,
  versionsBytes,
  mergeVersions,
  parseVersions,
  readVersions,
  versionsFor,
  versionsKey,
} from "@/lib/versions";
import { localBackend } from "@/lib/content-backend";
import { MemoryStorage } from "@/test/storages";

const AT = "2026-12-07T10:00:00.000Z";
const LATER = "2026-12-07T11:00:00.000Z";
const entry = (text: string, at = AT, id = `id-${text}`) => ({
  id,
  text,
  at,
  kind: "auto" as const,
});

describe("readVersions", () => {
  test("nothing stored is empty and healthy", async () => {
    expect(await readVersions(localBackend(new MemoryStorage()), "doc")).toEqual({
      state: emptyVersions(),
      corrupt: false,
      raw: null,
    });
  });

  test("malformed storage is corrupt", async () => {
    const storage = new MemoryStorage();
    storage.setItem(versionsKey("doc"), "{");
    expect(await readVersions(localBackend(storage), "doc")).toMatchObject({ corrupt: true });
  });

  test("drops invalid entries and keeps the rest", async () => {
    const storage = new MemoryStorage();
    storage.setItem(
      versionsKey("doc"),
      JSON.stringify({
        version: 1,
        entries: [
          entry("one"),
          { id: "bad", text: "", at: AT, kind: "auto" },
          { id: "bad-date", text: "two", at: "nope", kind: "auto" },
          { id: "bad-kind", text: "three", at: AT, kind: "nope" },
          { id: "long", text: "x".repeat(MAX_VERSION_TEXT + 1), at: AT, kind: "auto" },
        ],
      }),
    );

    expect(
      (await readVersions(localBackend(storage), "doc")).state.entries.map((item) => item.text),
    ).toEqual(["one"]);
  });
});

describe("appendVersion", () => {
  test("appends a reading", () => {
    const result = appendVersion(emptyVersions(), { text: "spoon", at: AT, kind: "auto" });

    expect(result.appended).toBe(true);
    expect(result.state.entries[0]).toMatchObject({ text: "spoon", at: AT, kind: "auto" });
  });

  test("skips empty, too short, too long and repeated readings", () => {
    const state = { version: 1 as const, entries: [entry("spoon")] };

    expect(appendVersion(state, { text: "   ", at: LATER, kind: "auto" }).appended).toBe(false);
    expect(appendVersion(state, { text: "ab", at: LATER, kind: "auto" }).appended).toBe(false);
    expect(
      appendVersion(state, { text: `abc ${"x".repeat(MAX_VERSION_TEXT)}`, at: LATER, kind: "auto" })
        .appended,
    ).toBe(false);
    expect(appendVersion(state, { text: "spoon", at: LATER, kind: "auto" }).appended).toBe(false);
  });

  test("consecutive automatic captures in one session coalesce", () => {
    let state = appendVersion(emptyVersions(), { text: "one", at: AT, kind: "auto" }).state;
    state = appendVersion(state, {
      text: "one two",
      at: "2026-12-07T10:05:00.000Z",
      kind: "auto",
    }).state;

    expect(state.entries).toHaveLength(1);
    expect(state.entries[0]).toMatchObject({
      text: "one two",
      at: "2026-12-07T10:05:00.000Z",
      kind: "auto",
    });

    const later = appendVersion(state, {
      text: "one two three",
      at: "2026-12-07T11:00:00.000Z",
      kind: "auto",
    }).state;
    expect(later.entries).toHaveLength(2);
  });

  test("a manual, share or boundary version ends the auto run", () => {
    const base = appendVersion(emptyVersions(), { text: "one", at: AT, kind: "auto" }).state;

    for (const kind of ["manual", "share", "boundary"] as const) {
      const broken = appendVersion(base, {
        text: "one two",
        at: "2026-12-07T10:01:00.000Z",
        kind,
      }).state;
      const next = appendVersion(broken, {
        text: "one two three",
        at: "2026-12-07T10:02:00.000Z",
        kind: "auto",
      }).state;
      expect(next.entries).toHaveLength(3);
    }
  });

  test("keeps only the newest by count and by bytes", () => {
    let state = emptyVersions();
    for (let index = 0; index < MAX_VERSIONS + 5; index += 1) {
      state = appendVersion(state, { text: `note ${index}`, at: AT, kind: "manual" }).state;
    }
    expect(state.entries).toHaveLength(MAX_VERSIONS);
    expect(state.entries.at(-1)?.text).toBe(`note ${MAX_VERSIONS + 4}`);

    let big = emptyVersions();
    for (let index = 0; index < 200; index += 1) {
      big = appendVersion(big, {
        text: `a${index}${"b".repeat(300)}`,
        at: AT,
        kind: "manual",
      }).state;
    }
    expect(versionsBytes(big)).toBeLessThanOrEqual(MAX_VERSION_BYTES);
    expect(big.entries.at(-1)?.text).toBe(`a199${"b".repeat(300)}`);
  });
});

describe("pins and palindromes", () => {
  test("a pin may be shorter than the capture floor", () => {
    const short = appendVersion(emptyVersions(), { text: "aa", at: AT, kind: "manual" });
    expect(short.appended).toBe(false);
    expect(short.reason).toBe("too_short");

    const pinned = appendVersion(emptyVersions(), {
      text: "aa",
      at: AT,
      kind: "manual",
      pinned: true,
    });
    expect(pinned.appended).toBe(true);
    expect(pinned.pinned).toBe(true);
    expect(pinned.state.entries[0]).toMatchObject({ text: "aa", pinned: true, palindromic: true });
  });

  test("a duplicate pin keeps the existing version instead of adding one", () => {
    const state = appendVersion(emptyVersions(), { text: "level", at: AT, kind: "auto" }).state;
    const result = appendVersion(state, { text: "level", at: LATER, kind: "manual", pinned: true });

    expect(result.appended).toBe(true);
    expect(result.state.entries).toHaveLength(1);
    expect(result.state.entries[0]).toMatchObject({ kind: "auto", pinned: true });
  });

  test("typed reasons tell a duplicate from a policy skip", () => {
    const state = { version: 1 as const, entries: [entry("spoon")] };

    expect(appendVersion(state, { text: "spoon", at: LATER, kind: "auto" }).reason).toBe(
      "duplicate",
    );
    expect(appendVersion(state, { text: "ab", at: LATER, kind: "auto" }).reason).toBe("too_short");
    expect(
      appendVersion(state, {
        text: `abc ${"x".repeat(MAX_VERSION_TEXT)}`,
        at: LATER,
        kind: "auto",
      }).reason,
    ).toBe("too_long");
  });

  test("a palindromic version is never coalesced away", () => {
    const base = appendVersion(emptyVersions(), { text: "racecar", at: AT, kind: "auto" });
    expect(base.state.entries[0]?.palindromic).toBe(true);

    // mirror editing deletes a letter and its mirror: the text stays a
    // palindrome while it shrinks
    const shorter = appendVersion(base.state, {
      text: "aceca",
      at: "2026-12-07T10:05:00.000Z",
      kind: "auto",
    });
    expect(shorter.state.entries).toHaveLength(2);
    expect(shorter.state.entries[0]?.text).toBe("racecar");
  });

  test("a pinned version is never coalesced away", () => {
    const base = appendVersion(emptyVersions(), { text: "spoon", at: AT, kind: "auto" }).state;
    const pinned = appendVersion(base, {
      text: "spoon",
      at: LATER,
      kind: "manual",
      pinned: true,
    }).state;
    const next = appendVersion(pinned, {
      text: "spoon fork",
      at: "2026-12-07T10:05:00.000Z",
      kind: "auto",
    });

    expect(next.state.entries).toHaveLength(2);
    expect(next.state.entries[0]?.text).toBe("spoon");
  });

  test("pruning drops non-palindromes before palindromes", () => {
    let state = appendVersion(emptyVersions(), { text: "aha", at: AT, kind: "manual" }).state;
    for (let index = 0; index < MAX_VERSIONS; index += 1) {
      state = appendVersion(state, {
        text: `note ${index}`,
        at: AT,
        kind: "manual",
      }).state;
    }

    expect(state.entries).toHaveLength(MAX_VERSIONS);
    expect(state.entries.some((item) => item.text === "aha")).toBe(true);
    // the oldest draft went instead of the palindrome
    expect(state.entries.some((item) => item.text === "note 0")).toBe(false);
  });

  test("the oldest pin is released once the pin budget is crossed", () => {
    let state = emptyVersions();
    for (let index = 0; index < MAX_PINNED + 1; index += 1) {
      state = appendVersion(state, {
        text: `note ${index}`,
        at: AT,
        kind: "manual",
        pinned: true,
      }).state;
    }

    const pins = state.entries.filter((item) => item.pinned);
    expect(pins).toHaveLength(MAX_PINNED);
    expect(pins[0]?.text).toBe("note 1");
    // the released pin is still a version; it simply lost its protection
    expect(state.entries.find((item) => item.text === "note 0")?.pinned).toBe(false);
  });

  test("pinned readings do not consume the draft budget", () => {
    let state = emptyVersions();
    for (let index = 0; index < 10; index += 1) {
      state = appendVersion(state, {
        text: `${index}${"x".repeat(19_999)}`,
        at: AT,
        kind: "manual",
        pinned: true,
      }).state;
    }
    state = appendVersion(state, {
      text: "a fresh draft",
      at: "2026-12-07T11:00:00.000Z",
      kind: "manual",
    }).state;

    expect(state.entries.filter((item) => item.pinned)).toHaveLength(10);
    expect(state.entries.some((item) => item.text === "a fresh draft")).toBe(true);
  });

  test("entries stored before the flags existed are classified on read", () => {
    expect(parseVersionFlags("abba")).toMatchObject({ palindromic: true, pinned: false });
    expect(parseVersionFlags("spoon")).toMatchObject({ palindromic: false, pinned: false });
    expect(
      parseVersions({
        version: 1,
        entries: [{ id: "a", text: "abba", at: AT, kind: "auto", pinned: true }],
      })?.entries[0],
    ).toMatchObject({ pinned: true, palindromic: true });
  });
});

const parseVersionFlags = (text: string) =>
  parseVersions({ version: 1, entries: [{ id: "a", text, at: AT, kind: "auto" }] })?.entries[0];

describe("mergeVersions", () => {
  test("keeps both sides once and sorts by time", () => {
    const current = { version: 1 as const, entries: [entry("one", "2026-12-07T09:00:00.000Z")] };
    const merged = mergeVersions(current, [
      entry("one", "2026-12-07T09:00:00.000Z"),
      entry("two", "2026-12-07T10:00:00.000Z"),
      entry("three", "2026-12-07T08:00:00.000Z"),
    ]);

    expect(merged.entries.map((item) => item.text)).toEqual(["three", "one", "two"]);
  });

  test("merge never loses a pin or a palindrome flag", () => {
    const current = { version: 1 as const, entries: [entry("one")] };
    const upgraded = mergeVersions(current, [{ ...entry("one"), pinned: true }]);
    expect(upgraded.entries[0]?.pinned).toBe(true);

    const pinned = { version: 1 as const, entries: [{ ...entry("two"), pinned: true }] };
    expect(mergeVersions(pinned, [entry("two")]).entries[0]?.pinned).toBe(true);

    const unflagged = {
      version: 1 as const,
      entries: [{ ...entry("three"), palindromic: false }],
    };
    expect(
      mergeVersions(unflagged, [{ ...entry("three"), palindromic: true }]).entries[0]?.palindromic,
    ).toBe(true);
  });
});

describe("versionsFor", () => {
  test("appends and reports the counts", async () => {
    const storage = new MemoryStorage();
    const store = versionsFor(localBackend(storage));

    expect(await store.append("doc", { text: "spoon", at: AT, kind: "auto" })).toMatchObject({
      appended: true,
      count: 1,
    });
    expect((await readVersions(localBackend(storage), "doc")).state.entries[0]?.text).toBe("spoon");
  });

  test("a short pin lands and a failed pin reports the reason", async () => {
    const storage = new MemoryStorage();
    const store = versionsFor(localBackend(storage));

    expect(
      await store.append("doc", { text: "aa", at: AT, kind: "manual", pinned: true }),
    ).toMatchObject({ appended: true, pinned: true, count: 1 });
    expect(
      await store.append("doc", { text: "aa", at: LATER, kind: "manual", pinned: true }),
    ).toMatchObject({ appended: false, pinned: true, reason: "duplicate" });
  });

  test("a failed write is not reported as a captured version", async () => {
    const storage = new MemoryStorage();
    const local = localBackend(storage);
    const store = versionsFor({
      ...local,
      writeVersions: async () => false,
    });

    expect(await store.append("doc", { text: "spoon", at: AT, kind: "auto" })).toMatchObject({
      appended: false,
      count: 0,
      failed: true,
    });
  });

  test("concurrent appends both land", async () => {
    const storage = new MemoryStorage();
    const store = versionsFor(localBackend(storage));

    const [first, second] = await Promise.all([
      store.append("doc", { text: "one", at: AT, kind: "auto" }),
      store.append("doc", { text: "two", at: LATER, kind: "auto" }),
    ]);

    expect(first.appended).toBe(true);
    expect(second.appended).toBe(true);
    const entries = (await readVersions(localBackend(storage), "doc")).state.entries;
    expect(entries.map((entry) => entry.text).sort()).toEqual(["one", "two"]);
  });

  test("a corrupt timeline refuses appends but can be cleared", async () => {
    const storage = new MemoryStorage();
    storage.setItem(versionsKey("doc"), "{broken");
    const store = versionsFor(localBackend(storage));

    expect((await store.append("doc", { text: "spoon", at: AT, kind: "auto" })).appended).toBe(
      false,
    );
    expect(await store.clear("doc")).toBe(true);
    expect(await readVersions(localBackend(storage), "doc")).toMatchObject({
      state: emptyVersions(),
      corrupt: false,
    });
  });

  test("pin toggles a version and unpin releases it", async () => {
    const storage = new MemoryStorage();
    const store = versionsFor(localBackend(storage));
    await store.append("doc", { text: "spoon", at: AT, kind: "auto" });
    await store.append("doc", { text: "guitar", at: LATER, kind: "manual" });
    const entries = (await readVersions(localBackend(storage), "doc")).state.entries;
    const target = entries[1]!;

    expect(await store.pin("doc", target.id, true)).toMatchObject({
      ok: true,
      count: 2,
      pinned: true,
    });
    expect(
      (await readVersions(localBackend(storage), "doc")).state.entries.find(
        (entry) => entry.id === target.id,
      )?.pinned,
    ).toBe(true);

    expect(await store.pin("doc", target.id, false)).toMatchObject({
      ok: true,
      count: 2,
      pinned: false,
    });
    expect(
      (await readVersions(localBackend(storage), "doc")).state.entries.find(
        (entry) => entry.id === target.id,
      )?.pinned,
    ).toBe(false);
  });

  test("pinning at the pin budget reports that the version was not kept", async () => {
    const storage = new MemoryStorage();
    const entries = Array.from({ length: MAX_PINNED }, (_, index) => ({
      ...entry(`reading-${index}`, AT, `pin-${index}`),
      pinned: true,
    }));
    const oldest = { ...entry("oldest", AT, "oldest"), pinned: false };
    storage.setItem(
      versionsKey("doc"),
      JSON.stringify({ version: 1, entries: [oldest, ...entries] }),
    );
    const store = versionsFor(localBackend(storage));

    const result = await store.pin("doc", "oldest", true);

    expect(result.ok).toBe(true);
    expect(result.pinned).toBe(false);
    expect(
      (await readVersions(localBackend(storage), "doc")).state.entries.find(
        (entry) => entry.id === "oldest",
      )?.pinned,
    ).not.toBe(true);
  });

  test("a failed pin write is reported, and a corrupt timeline refuses pins", async () => {
    const storage = new MemoryStorage();
    const local = localBackend(storage);
    const failing = versionsFor({ ...local, writeVersions: async () => false });
    await versionsFor(local).append("doc", { text: "spoon", at: AT, kind: "auto" });
    const target = (await readVersions(local, "doc")).state.entries[0]!;

    expect(await failing.pin("doc", target.id, true)).toMatchObject({ ok: false, pinned: false });

    storage.setItem(versionsKey("doc"), "{broken");
    expect(await failing.pin("doc", target.id, true)).toMatchObject({ ok: false, pinned: false });
    expect(await versionsFor(local).pin("doc", "missing", true)).toMatchObject({ ok: false });
  });

  test("parseVersions requires the version and entries", () => {
    expect(parseVersions({ version: 1, entries: [] })).not.toBeNull();
    expect(parseVersions({ version: 1 })).toBeNull();
    expect(parseVersions(null)).toBeNull();
  });
});
