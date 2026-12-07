import { describe, expect, test } from "vite-plus/test";

import { localBackend } from "@/lib/content-backend";
import { DOCS_INDEX_KEY, docKey, documentsFor, readIndex } from "@/lib/documents";
import { LEGACY_ARCHIVE_KEY, LEGACY_DOC_KEY, migrateStorage } from "@/lib/migrate";
import { textToDoc } from "@/lib/share-link";
import { readVersions } from "@/lib/versions";
import { testSchema } from "@/test/schema";
import { MemoryStorage } from "@/test/storages";

const AT = "2026-12-01T10:00:00.000Z";

describe("migrateStorage", () => {
  test("with nothing to migrate, it writes an empty index once", async () => {
    const storage = new MemoryStorage();

    expect(await migrateStorage(storage, testSchema)).toEqual({ migrated: true, firstDocId: null });
    expect(storage.getItem(DOCS_INDEX_KEY)).not.toBeNull();
    expect(await migrateStorage(storage, testSchema)).toEqual({
      migrated: false,
      firstDocId: null,
    });
  });

  test("the live document becomes a starred document", async () => {
    const storage = new MemoryStorage();
    storage.setItem(LEGACY_DOC_KEY, JSON.stringify(textToDoc("A b, b a")));

    const result = await migrateStorage(storage, testSchema);

    expect(result.migrated).toBe(true);
    expect(result.firstDocId).not.toBeNull();
    const documents = documentsFor(storage);
    expect(await documents.readText(result.firstDocId!)).toBe("A b, b a");
    expect(documents.meta(result.firstDocId!)).toMatchObject({ starred: true, isPalindrome: true });
    expect(storage.getItem(docKey(result.firstDocId!))).not.toBeNull();
    // the legacy key is left as a rollback path
    expect(storage.getItem(LEGACY_DOC_KEY)).not.toBeNull();
  });

  test("snapshot archive items become documents with one version each", async () => {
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

    const result = await migrateStorage(storage, testSchema);

    const index = readIndex(storage).index;
    expect(index.documents).toHaveLength(2);
    const level = index.documents.find((meta) => meta.preview === "Level");
    expect(level?.starred).toBe(true);
    const timeline = (await readVersions(localBackend(storage), level!.id)).state.entries;
    expect(timeline).toHaveLength(1);
    expect(timeline[0]?.text).toBe("Level");
    expect(result.firstDocId).not.toBeNull();
  });

  test("the live document and the archive dedupe by reading", async () => {
    const storage = new MemoryStorage();
    storage.setItem(LEGACY_DOC_KEY, JSON.stringify(textToDoc("Level")));
    storage.setItem(
      LEGACY_ARCHIVE_KEY,
      JSON.stringify({
        version: 1,
        items: [{ id: "a", text: "level!", addedAt: AT, updatedAt: AT, starred: false }],
      }),
    );

    await migrateStorage(storage, testSchema);

    expect(readIndex(storage).index.documents).toHaveLength(1);
  });

  test("a corrupt legacy document is skipped, not fatal", async () => {
    const storage = new MemoryStorage();
    storage.setItem(LEGACY_DOC_KEY, JSON.stringify({ type: "doc", content: [{ type: "bogus" }] }));

    const result = await migrateStorage(storage, testSchema);

    expect(result.firstDocId).toBeNull();
    expect(readIndex(storage).index.documents).toEqual([]);
  });

  test("without storage nothing is read or written", async () => {
    expect(await migrateStorage(null, testSchema)).toEqual({ migrated: false, firstDocId: null });
  });

  test("a failed content write leaves the index absent and retries", async () => {
    const storage = new MemoryStorage();
    storage.setItem(LEGACY_DOC_KEY, JSON.stringify(textToDoc("Level")));
    const backend = localBackend(storage);

    const failed = await migrateStorage(storage, testSchema, {
      ...backend,
      writeBatch: async () => false,
    });

    expect(failed).toEqual({ migrated: false, firstDocId: null });
    expect(readIndex(storage).raw).toBeNull();

    const retried = await migrateStorage(storage, testSchema, backend);
    expect(retried.migrated).toBe(true);
    expect(readIndex(storage).index.documents).toHaveLength(1);
    expect(await documentsFor(storage, backend).readText(retried.firstDocId!)).toBe("Level");
  });

  test("concurrent callers share one migration", async () => {
    const storage = new MemoryStorage();
    storage.setItem(LEGACY_DOC_KEY, JSON.stringify(textToDoc("Level")));
    const backend = localBackend(storage);

    const [first, second] = await Promise.all([
      migrateStorage(storage, testSchema, backend),
      migrateStorage(storage, testSchema, backend),
    ]);

    expect(second).toBe(first);
    expect(readIndex(storage).index.documents).toHaveLength(1);
  });
});
