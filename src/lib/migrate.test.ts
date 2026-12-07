import { describe, expect, test } from "vite-plus/test";

import { DOCS_INDEX_KEY, docKey, documentsFor, readIndex } from "@/lib/documents";
import { LEGACY_ARCHIVE_KEY, LEGACY_DOC_KEY, migrateStorage } from "@/lib/migrate";
import { textToDoc } from "@/lib/share-link";
import { readVersions } from "@/lib/versions";
import { testSchema } from "@/test/schema";
import { MemoryStorage } from "@/test/storages";

const AT = "2026-12-01T10:00:00.000Z";

describe("migrateStorage", () => {
  test("with nothing to migrate, it writes an empty index once", () => {
    const storage = new MemoryStorage();

    expect(migrateStorage(storage, testSchema)).toEqual({ migrated: true, firstDocId: null });
    expect(storage.getItem(DOCS_INDEX_KEY)).not.toBeNull();
    expect(migrateStorage(storage, testSchema)).toEqual({ migrated: false, firstDocId: null });
  });

  test("the live document becomes a starred document", () => {
    const storage = new MemoryStorage();
    storage.setItem(LEGACY_DOC_KEY, JSON.stringify(textToDoc("A b, b a")));

    const result = migrateStorage(storage, testSchema);

    expect(result.migrated).toBe(true);
    expect(result.firstDocId).not.toBeNull();
    const documents = documentsFor(storage);
    expect(documents.readText(result.firstDocId!)).toBe("A b, b a");
    expect(documents.meta(result.firstDocId!)).toMatchObject({ starred: true, isPalindrome: true });
    expect(storage.getItem(docKey(result.firstDocId!))).not.toBeNull();
    // the legacy key is left as a rollback path
    expect(storage.getItem(LEGACY_DOC_KEY)).not.toBeNull();
  });

  test("snapshot archive items become documents with one version each", () => {
    const storage = new MemoryStorage();
    storage.setItem(
      LEGACY_ARCHIVE_KEY,
      JSON.stringify({
        version: 1,
        items: [
          { id: "a", text: "Level", addedAt: AT, updatedAt: AT, starred: true },
          { id: "b", text: "spoon", addedAt: AT, updatedAt: AT, starred: false },
        ],
      }),
    );

    const result = migrateStorage(storage, testSchema);

    const index = readIndex(storage).index;
    expect(index.documents).toHaveLength(2);
    const level = index.documents.find((meta) => meta.preview === "Level");
    expect(level?.starred).toBe(true);
    expect(readVersions(storage, level!.id).state.entries).toHaveLength(1);
    expect(readVersions(storage, level!.id).state.entries[0]?.text).toBe("Level");
    expect(result.firstDocId).not.toBeNull();
  });

  test("the live document and the archive dedupe by reading", () => {
    const storage = new MemoryStorage();
    storage.setItem(LEGACY_DOC_KEY, JSON.stringify(textToDoc("Level")));
    storage.setItem(
      LEGACY_ARCHIVE_KEY,
      JSON.stringify({
        version: 1,
        items: [{ id: "a", text: "level!", addedAt: AT, updatedAt: AT, starred: false }],
      }),
    );

    migrateStorage(storage, testSchema);

    expect(readIndex(storage).index.documents).toHaveLength(1);
  });

  test("a corrupt legacy document is skipped, not fatal", () => {
    const storage = new MemoryStorage();
    storage.setItem(LEGACY_DOC_KEY, JSON.stringify({ type: "doc", content: [{ type: "bogus" }] }));

    const result = migrateStorage(storage, testSchema);

    expect(result.firstDocId).toBeNull();
    expect(readIndex(storage).index.documents).toEqual([]);
  });

  test("without storage nothing is read or written", () => {
    expect(migrateStorage(null, testSchema)).toEqual({ migrated: false, firstDocId: null });
  });
});
