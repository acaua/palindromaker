import { describe, expect, test } from "vite-plus/test";

import {
  MAX_VERSIONS,
  MAX_VERSION_BYTES,
  appendVersion,
  emptyVersions,
  versionsBytes,
  mergeVersions,
  parseVersions,
  readVersions,
  versionsFor,
  versionsKey,
} from "@/lib/versions";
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
  test("nothing stored is empty and healthy", () => {
    expect(readVersions(new MemoryStorage(), "doc")).toEqual({
      state: emptyVersions(),
      corrupt: false,
      raw: null,
    });
  });

  test("malformed storage is corrupt", () => {
    const storage = new MemoryStorage();
    storage.setItem(versionsKey("doc"), "{");
    expect(readVersions(storage, "doc")).toMatchObject({ corrupt: true });
  });

  test("drops invalid entries and keeps the rest", () => {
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
          { id: "long", text: "x".repeat(20_001), at: AT, kind: "auto" },
        ],
      }),
    );

    expect(readVersions(storage, "doc").state.entries.map((item) => item.text)).toEqual(["one"]);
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
      appendVersion(state, { text: `abc ${"x".repeat(20_000)}`, at: LATER, kind: "auto" }).appended,
    ).toBe(false);
    expect(appendVersion(state, { text: "spoon", at: LATER, kind: "auto" }).appended).toBe(false);
  });

  test("keeps only the newest by count and by bytes", () => {
    let state = emptyVersions();
    for (let index = 0; index < MAX_VERSIONS + 5; index += 1) {
      state = appendVersion(state, { text: `note ${index}`, at: AT, kind: "auto" }).state;
    }
    expect(state.entries).toHaveLength(MAX_VERSIONS);
    expect(state.entries.at(-1)?.text).toBe(`note ${MAX_VERSIONS + 4}`);

    let big = emptyVersions();
    for (let index = 0; index < 200; index += 1) {
      big = appendVersion(big, { text: `a${index}${"b".repeat(300)}`, at: AT, kind: "auto" }).state;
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
  test("appends and reports the counts", () => {
    const storage = new MemoryStorage();
    const store = versionsFor(storage);

    expect(store.append("doc", { text: "spoon", at: AT, kind: "auto" })).toMatchObject({
      appended: true,
      count: 1,
    });
    expect(readVersions(storage, "doc").state.entries[0]?.text).toBe("spoon");
  });

  test("a failed write is not reported as a captured version", () => {
    const storage = new MemoryStorage();
    const store = versionsFor({
      getItem: (key) => storage.getItem(key),
      setItem: () => {
        throw new Error("quota exceeded");
      },
      removeItem: (key) => storage.removeItem(key),
    });

    expect(store.append("doc", { text: "spoon", at: AT, kind: "auto" })).toEqual({
      appended: false,
      count: 0,
      bytes: 0,
    });
  });

  test("a corrupt timeline refuses appends but can be cleared", () => {
    const storage = new MemoryStorage();
    storage.setItem(versionsKey("doc"), "{broken");
    const store = versionsFor(storage);

    expect(store.append("doc", { text: "spoon", at: AT, kind: "auto" }).appended).toBe(false);
    expect(store.clear("doc")).toBe(true);
    expect(readVersions(storage, "doc")).toMatchObject({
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
