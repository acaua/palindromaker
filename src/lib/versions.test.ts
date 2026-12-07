import { describe, expect, test } from "vite-plus/test";

import {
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

  test("parseVersions requires the version and entries", () => {
    expect(parseVersions({ version: 1, entries: [] })).not.toBeNull();
    expect(parseVersions({ version: 1 })).toBeNull();
    expect(parseVersions(null)).toBeNull();
  });
});
