import { describe, expect, test } from "vite-plus/test";

import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  MAX_BACKUP_CHARS,
  backupNudge,
  buildBackup,
  mergeDocuments,
  parseBackup,
  serializeBackup,
} from "@/lib/backup";
import type { DocumentModel } from "@/lib/documents";

const AT = "2026-12-07T10:00:00.000Z";
const LATER = "2026-12-07T11:00:00.000Z";

const model = (text: string, overrides: Partial<DocumentModel> = {}): DocumentModel => ({
  id: `doc-${text}`,
  title: null,
  createdAt: AT,
  updatedAt: AT,
  starred: false,
  text,
  versions: [],
  ...overrides,
});

describe("backup files", () => {
  test("round-trip the documents and versions", () => {
    const documents = [model("Level", { starred: true }), model("spoon")];
    const parsed = parseBackup(serializeBackup(buildBackup({ documents, at: AT })));

    expect(parsed).toEqual({ ok: true, value: documents });
  });

  test("reject foreign formats, newer versions, non-JSON and oversized input", () => {
    expect(parseBackup(JSON.stringify({ format: "other", version: 2, documents: [] }))).toEqual({
      ok: false,
      reason: "format",
    });
    expect(
      parseBackup(JSON.stringify({ format: BACKUP_FORMAT, version: 3, documents: [] })),
    ).toEqual({ ok: false, reason: "version" });
    expect(parseBackup("{")).toEqual({ ok: false, reason: "invalid" });
    expect(
      parseBackup(
        JSON.stringify({ format: BACKUP_FORMAT, version: BACKUP_VERSION, documents: {} }),
      ),
    ).toEqual({ ok: false, reason: "invalid" });
    expect(parseBackup("x".repeat(MAX_BACKUP_CHARS + 1))).toEqual({
      ok: false,
      reason: "tooLarge",
    });
  });

  test("drop invalid documents and versions, and duplicates by reading", () => {
    const parsed = parseBackup(
      JSON.stringify({
        format: BACKUP_FORMAT,
        version: BACKUP_VERSION,
        exportedAt: AT,
        documents: [
          model("Level", {
            versions: [
              { id: "v", text: "Level", at: AT, kind: "auto" },
              { id: "bad", text: "", at: AT, kind: "auto" },
            ],
          }),
          { id: "bad", createdAt: "nope", updatedAt: AT, text: "Noon" },
          model("level!", { id: "dupe" }),
          model("x".repeat(20_001)),
        ],
      }),
    );

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    // the long document is valid: the file carries the current text whatever
    // its length, only the versions are capped
    expect(parsed.value).toHaveLength(2);
    expect(parsed.value[0]?.text).toBe("Level");
    expect(parsed.value[0]?.versions).toHaveLength(1);
    expect(parsed.value[1]?.text).toHaveLength(20_001);
  });

  test("a 501-document backup is accepted now that the guard covers the library", () => {
    const documents = Array.from({ length: 501 }, (_, index) => ({
      id: `doc-${index}`,
      title: null,
      createdAt: AT,
      updatedAt: AT,
      starred: false,
      text: `note ${String.fromCharCode(97 + Math.floor(index / 26))}${String.fromCharCode(
        97 + (index % 26),
      )}`,
      versions: [],
    }));
    const parsed = parseBackup(serializeBackup(buildBackup({ documents, at: AT })));

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value).toHaveLength(501);
  });

  test("a document past the version cap still round-trips", () => {
    const text = "x".repeat(30_000);
    const parsed = parseBackup(serializeBackup(buildBackup({ documents: [model(text)], at: AT })));

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value[0]?.text).toHaveLength(30_000);
  });
});

describe("mergeDocuments", () => {
  test("adds new documents", () => {
    const merged = mergeDocuments([], [model("Level")]);

    expect(merged.documents).toHaveLength(1);
    expect(merged).toMatchObject({ added: 1, updated: 0, skipped: 0 });
  });

  test("the newer text wins, stars merge, and the current id stays", () => {
    const current = [model("Level", { id: "current", starred: false })];
    const imported = [model("LEVEL!", { id: "imported", starred: true, updatedAt: LATER })];

    const merged = mergeDocuments(current, imported);

    expect(merged.documents[0]).toMatchObject({
      id: "current",
      text: "LEVEL!",
      starred: true,
      updatedAt: LATER,
    });
    expect(merged).toMatchObject({ added: 0, updated: 1, skipped: 0 });
  });

  test("an older import cannot overwrite the current text; an unchanged duplicate is skipped", () => {
    const merged = mergeDocuments(
      [model("Level", { updatedAt: LATER })],
      [model("LEVEL!", { updatedAt: AT }), model("Level", { updatedAt: LATER })],
    );

    expect(merged.documents[0]?.text).toBe("Level");
    expect(merged).toMatchObject({ added: 0, updated: 0, skipped: 2 });
  });

  test("a custom title survives a derived one", () => {
    const merged = mergeDocuments(
      [model("Level", { title: "Mine", updatedAt: LATER })],
      [model("Level", { title: null, updatedAt: AT })],
    );

    expect(merged.documents[0]?.title).toBe("Mine");
  });

  test("the newer custom title wins between two custom titles", () => {
    const merged = mergeDocuments(
      [model("Level", { title: "Old", updatedAt: AT })],
      [model("Level", { title: "New", updatedAt: LATER })],
    );

    expect(merged.documents[0]?.title).toBe("New");
  });

  test("versions merge by time and text", () => {
    const merged = mergeDocuments(
      [
        model("Level", {
          versions: [{ id: "a", text: "Level", at: AT, kind: "auto" }],
        }),
      ],
      [
        model("Level", {
          versions: [
            { id: "a", text: "Level", at: AT, kind: "auto" },
            { id: "b", text: "Level", at: LATER, kind: "manual" },
          ],
          updatedAt: LATER,
        }),
      ],
    );

    expect(merged.documents[0]?.versions.map((version) => version.id)).toEqual(["a", "b"]);
  });

  test("an imported copy can pin an already-present version", () => {
    // nothing else differs: same text, title, timestamps and version count.
    // The only change is that the imported version is pinned.
    const merged = mergeDocuments(
      [
        model("Level", {
          versions: [{ id: "a", text: "Level", at: AT, kind: "manual", pinned: false }],
        }),
      ],
      [
        model("Level", {
          versions: [{ id: "a", text: "Level", at: AT, kind: "manual", pinned: true }],
        }),
      ],
    );

    expect(merged).toMatchObject({ added: 0, updated: 1, skipped: 0 });
    expect(merged.documents[0]?.versions[0]?.pinned).toBe(true);
  });

  test("an imported copy can upgrade a version's palindromic flag", () => {
    const merged = mergeDocuments(
      [
        model("Level", {
          versions: [{ id: "a", text: "Level", at: AT, kind: "manual", palindromic: false }],
        }),
      ],
      [
        model("Level", {
          versions: [{ id: "a", text: "Level", at: AT, kind: "manual", palindromic: true }],
        }),
      ],
    );

    expect(merged).toMatchObject({ added: 0, updated: 1, skipped: 0 });
    expect(merged.documents[0]?.versions[0]?.palindromic).toBe(true);
  });

  test("a text with no letters is kept as its own document", () => {
    const merged = mergeDocuments([], [model("12321")]);
    expect(merged).toMatchObject({ added: 1, updated: 0, skipped: 0 });
    expect(merged.documents[0]?.text).toBe("12321");
  });
});

describe("a large library", () => {
  test("backs up and imports with nothing dropped", () => {
    const models = Array.from({ length: 2_500 }, (_, index) =>
      model(`note ${"x".repeat((index % 50) + 1)} ${"y".repeat(Math.floor(index / 50) + 1)}`, {
        id: `doc-${index}`,
        starred: index === 0,
      }),
    );

    const parsed = parseBackup(serializeBackup(buildBackup({ documents: models, at: AT })));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const merged = mergeDocuments([], parsed.value);
    expect(merged.documents).toHaveLength(2_500);
    expect(merged.documents.find((doc) => doc.id === "doc-0")?.starred).toBe(true);
  });
});

describe("backupNudge", () => {
  const now = Date.parse("2026-12-19T12:00:00.000Z");
  const doc = (updatedAt: string) => ({ updatedAt });

  test("no nudge without a previous backup or a valid date", () => {
    expect(backupNudge({ lastBackupAt: null, now, documents: [] })).toBeNull();
    expect(backupNudge({ lastBackupAt: "not a date", now, documents: [] })).toBeNull();
  });

  test("an old backup is stale even when little changed", () => {
    expect(
      backupNudge({
        lastBackupAt: "2026-11-18T12:00:00.000Z",
        now,
        documents: [doc("2026-11-19T12:00:00.000Z")],
      }),
    ).toBe("stale");
  });

  test("many documents changed since a recent backup is a nudge", () => {
    const lastBackupAt = "2026-12-18T12:00:00.000Z";
    const changed = Array.from({ length: 10 }, () => doc("2026-12-19T10:00:00.000Z"));
    expect(backupNudge({ lastBackupAt, now, documents: changed })).toBe("grown");
    expect(backupNudge({ lastBackupAt, now, documents: changed.slice(0, 9) })).toBeNull();
  });

  test("a fresh backup with few changes stays quiet", () => {
    expect(
      backupNudge({
        lastBackupAt: "2026-12-18T12:00:00.000Z",
        now,
        documents: [doc("2026-12-18T11:00:00.000Z")],
      }),
    ).toBeNull();
  });
});
