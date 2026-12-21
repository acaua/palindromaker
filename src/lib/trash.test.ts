import { describe, expect, test } from "vite-plus/test";

import { localBackend } from "@/lib/content-backend";
import { TRASH_KEY } from "@/lib/content-keys";
import { DOCS_INDEX_KEY, documentsFor } from "@/lib/documents";
import type { DocumentMeta } from "@/lib/documents";
import {
  MAX_TRASH,
  TRASH_SETTLE_MS,
  TRASH_TTL_MS,
  emptyTrash,
  parseTrash,
  readTrash,
  trashFor,
} from "@/lib/trash";
import { FailingStorage, MemoryStorage } from "@/test/storages";

const AT = "2026-12-07T10:00:00.000Z";

const fakeMeta = (id: string): DocumentMeta => ({
  id,
  title: null,
  preview: "Level",
  isPalindrome: true,
  letterCount: 5,
  textLength: 5,
  createdAt: AT,
  updatedAt: AT,
  starred: false,
  versionCount: 0,
  versionBytes: 0,
});

const setup = async () => {
  const storage = new MemoryStorage();
  const backend = localBackend(storage);
  const documents = documentsFor(storage, backend);
  const trash = trashFor(storage, documents);
  return { storage, backend, documents, trash };
};

// a backend whose batch write fails: purge and sweep must stay retryable
const failingSetup = async () => {
  const storage = new MemoryStorage();
  const backend = { ...localBackend(storage), writeBatch: async () => false };
  const documents = documentsFor(storage, backend);
  const trash = trashFor(storage, documents);
  return { storage, backend, documents, trash };
};

const seedDocument = async ({ documents }: Awaited<ReturnType<typeof setup>>) => {
  const id = await documents.create({ text: "Level", index: true });
  if (!id) throw new Error("document was not created");
  const snapshot = await documents.unindex(id);
  if (!snapshot?.meta) throw new Error("document was not unindexed");
  return { id, meta: snapshot.meta };
};

describe("trash", () => {
  test("parse keeps well-shaped entries and drops the rest", () => {
    expect(parseTrash(null)).toBeNull();
    expect(
      parseTrash({
        version: 1,
        entries: [
          { id: "a", deletedAt: AT, meta: { id: "a", createdAt: AT, updatedAt: AT } },
          { id: "b", deletedAt: AT, meta: { id: "other", createdAt: AT, updatedAt: AT } },
          { id: "c", deletedAt: "nope", meta: { id: "c", createdAt: AT, updatedAt: AT } },
        ],
      })?.entries.map((entry) => entry.id),
    ).toEqual(["a"]);
  });

  test("add lists newest first and caps the entries", async () => {
    const { storage, trash } = await setup();
    for (let index = 0; index < MAX_TRASH + 2; index += 1) {
      trash.add({
        id: `doc-${index}`,
        deletedAt: new Date(2026, 0, index + 1).toISOString(),
        meta: {
          id: `doc-${index}`,
          title: null,
          preview: "Level",
          isPalindrome: true,
          letterCount: 5,
          textLength: 5,
          createdAt: AT,
          updatedAt: AT,
          starred: false,
          versionCount: 0,
          versionBytes: 0,
        },
      });
    }

    const entries = trash.list();
    expect(entries).toHaveLength(MAX_TRASH);
    expect(entries[0]?.id).toBe(`doc-${MAX_TRASH + 1}`);
    expect(trash.has(`doc-${MAX_TRASH + 1}`)).toBe(true);
    expect(storage.getItem(TRASH_KEY)).not.toBeNull();
    // the pointers pushed out by the cap wait for the sweep, not silence
    expect(readTrash(storage).evicted).toEqual(["doc-0", "doc-1"]);
  });

  test("the sweep purges evicted content and clears the list", async () => {
    const { storage, trash } = await setup();
    for (let index = 0; index < MAX_TRASH + 1; index += 1) {
      trash.add({
        id: `doc-${index}`,
        deletedAt: new Date(2026, 0, index + 1).toISOString(),
        meta: {
          id: `doc-${index}`,
          title: null,
          preview: "Level",
          isPalindrome: true,
          letterCount: 5,
          textLength: 5,
          createdAt: AT,
          updatedAt: AT,
          starred: false,
          versionCount: 0,
          versionBytes: 0,
        },
      });
    }
    expect(readTrash(storage).evicted).toEqual(["doc-0"]);

    await trash.sweep();

    expect(readTrash(storage).evicted).toEqual([]);
  });

  test("restore puts the document back without rewriting its content", async () => {
    const context = await setup();
    const { documents, trash } = context;
    const { id, meta } = await seedDocument(context);
    trash.add({ id, meta, deletedAt: AT });
    expect(documents.meta(id)).toBeNull();

    expect(await trash.restore(id)).toBe(true);
    expect(documents.meta(id)).toMatchObject({ id, starred: false });
    expect(await documents.readText(id)).toBe("Level");
    expect(trash.has(id)).toBe(false);
  });

  test("a document whose content is gone cannot be restored", async () => {
    const context = await setup();
    const { documents, trash } = context;
    const { id, meta } = await seedDocument(context);
    trash.add({ id, meta, deletedAt: AT });
    await documents.purge(id);

    expect(await trash.restore(id)).toBe(false);
    expect(trash.has(id)).toBe(false);
    expect(documents.meta(id)).toBeNull();
  });

  test("purge removes the pointer and the content", async () => {
    const context = await setup();
    const { backend, trash } = context;
    const { id, meta } = await seedDocument(context);
    trash.add({ id, meta, deletedAt: AT });

    expect(await trash.purge(id)).toBe(true);
    expect(trash.has(id)).toBe(false);
    expect(await backend.readDoc(id)).toBeNull();
  });

  test("the sweep purges expired entries and drops resurrected ones", async () => {
    const context = await setup();
    const { backend, documents, trash } = context;
    const old = await seedDocument(context);
    trash.add({
      id: old.id,
      meta: old.meta,
      deletedAt: new Date(Date.now() - TRASH_TTL_MS - 1000).toISOString(),
    });
    await trash.sweep();
    expect(trash.has(old.id)).toBe(false);
    expect(await backend.readDoc(old.id)).toBeNull();

    const live = await seedDocument(context);
    trash.add({ id: live.id, meta: live.meta, deletedAt: AT });
    // the document came back (another tab, or the back button)
    expect(documents.readmit(live.id, live.meta)).toBe(true);
    await trash.sweep();
    expect(trash.has(live.id)).toBe(false);
  });

  test("blocked storage simply has no trash", async () => {
    const documents = documentsFor(null);
    const trash = trashFor(null, documents);

    expect(trash.list()).toEqual([]);
    expect(trash.has("doc")).toBe(false);
    expect(
      trash.add({
        id: "doc",
        deletedAt: AT,
        meta: {
          id: "doc",
          title: null,
          preview: "Level",
          isPalindrome: true,
          letterCount: 5,
          textLength: 5,
          createdAt: AT,
          updatedAt: AT,
          starred: false,
          versionCount: 0,
          versionBytes: 0,
        },
      }),
    ).toBe(false);
    await trash.sweep();
    expect(await trash.restore("doc")).toBe(false);
    expect(await trash.purge("doc")).toBe(false);
    trash.clear();
  });

  test("the sweep never purges a document that came back", async () => {
    const context = await setup();
    const { backend, documents, trash } = context;
    const live = await seedDocument(context);
    trash.add({
      id: live.id,
      meta: live.meta,
      deletedAt: new Date(Date.now() - TRASH_TTL_MS - 1000).toISOString(),
    });
    // another tab (or the back button) brought the document back
    expect(documents.readmit(live.id, live.meta)).toBe(true);

    await trash.sweep();

    expect(trash.has(live.id)).toBe(false);
    expect(await backend.readDoc(live.id)).not.toBeNull();
    expect(documents.meta(live.id)).not.toBeNull();
  });

  test("a delete in progress is left alone by a sweep", async () => {
    const context = await setup();
    const { documents, trash } = context;
    const live = await seedDocument(context);
    // the pointer exists while the index entry does too: the delete has not
    // finished yet, so another tab's sweep must not drop the pointer
    expect(documents.readmit(live.id, live.meta)).toBe(true);
    trash.add({ id: live.id, meta: live.meta, deletedAt: new Date().toISOString() });

    await trash.sweep();

    expect(trash.has(live.id)).toBe(true);
  });

  test("a failed purge keeps the pointer", async () => {
    const context = await failingSetup();
    const { trash } = context;
    const { id, meta } = await seedDocument(context);
    trash.add({ id, meta, deletedAt: AT });

    expect(await trash.purge(id)).toBe(false);
    expect(trash.has(id)).toBe(true);
  });

  test("a failed sweep purge keeps the expired entry", async () => {
    const context = await failingSetup();
    const { trash } = context;
    const { id, meta } = await seedDocument(context);
    trash.add({
      id,
      meta,
      deletedAt: new Date(Date.now() - TRASH_TTL_MS - 1000).toISOString(),
    });

    await trash.sweep();

    expect(trash.has(id)).toBe(true);
  });

  test("a failed evicted purge keeps the id for the next sweep", async () => {
    const context = await failingSetup();
    const { storage, trash } = context;
    const { id, meta } = await seedDocument(context);
    trash.add({ id, meta, deletedAt: new Date(2025, 0, 1).toISOString() });
    for (let index = 0; index < MAX_TRASH; index += 1) {
      trash.add({
        id: `doc-${index}`,
        meta: fakeMeta(`doc-${index}`),
        deletedAt: new Date(2026, 0, index + 1).toISOString(),
      });
    }

    expect(readTrash(storage).entries.some((entry) => entry.id === id)).toBe(false);
    expect(readTrash(storage).evicted).toContain(id);

    await trash.sweep();

    expect(readTrash(storage).evicted).toContain(id);
  });

  test("clear drops the pointer", async () => {
    const { storage, trash } = await setup();
    trash.add({
      id: "doc",
      deletedAt: AT,
      meta: {
        id: "doc",
        title: null,
        preview: "Level",
        isPalindrome: true,
        letterCount: 5,
        textLength: 5,
        createdAt: AT,
        updatedAt: AT,
        starred: false,
        versionCount: 0,
        versionBytes: 0,
      },
    });
    trash.clear();

    expect(readTrash(storage)).toEqual(emptyTrash());
  });

  test("parse keeps the newest entries and accounts for every evicted id", () => {
    const entries = Array.from({ length: MAX_TRASH + 2 }, (_, index) => ({
      id: `d${index}`,
      deletedAt: new Date(2026, 0, index + 1).toISOString(),
      meta: fakeMeta(`d${index}`),
    }));
    const parsed = parseTrash({
      version: 1,
      entries: [null, "junk", ...entries, entries[0]],
      evicted: [42, "d0", "d2", "d2", "gone", "d0"],
    });
    expect(parsed?.entries.map((entry) => entry.id)).toEqual(
      entries.slice(-MAX_TRASH).map((entry) => entry.id),
    );
    // the cap pushed out d0 and d1; d0 was already named in evicted, once
    expect(parsed?.evicted).toEqual(["d0", "gone", "d1"]);
    // an older store without an evicted list still queues its overflow
    expect(parseTrash({ version: 1, entries })?.evicted).toEqual(["d0", "d1"]);
    expect(parseTrash({ version: 2, entries: [] })).toBeNull();
  });

  test("add reports a refused write instead of pretending", () => {
    const storage = new FailingStorage();
    const trash = trashFor(storage, documentsFor(storage, localBackend(storage)));

    expect(trash.add({ id: "doc", meta: fakeMeta("doc"), deletedAt: AT })).toBe(false);
  });

  test("concurrent sweeps share one run and a later sweep starts fresh", async () => {
    const storage = new MemoryStorage();
    const base = localBackend(storage);
    let batches = 0;
    const backend = {
      ...base,
      writeBatch: async (items: Parameters<typeof base.writeBatch>[0]) => {
        batches += 1;
        return base.writeBatch(items);
      },
    };
    const documents = documentsFor(storage, backend);
    const trash = trashFor(storage, documents);
    const id = await documents.create({ text: "Level", index: true });
    if (!id) throw new Error("document was not created");
    const snapshot = await documents.unindex(id);
    if (!snapshot?.meta) throw new Error("document was not unindexed");
    trash.add({
      id,
      meta: snapshot.meta,
      deletedAt: new Date(Date.now() - TRASH_TTL_MS - 1000).toISOString(),
    });
    const before = batches;

    const first = trash.sweep();
    const second = trash.sweep();
    expect(second).toBe(first);
    await first;
    expect(batches - before).toBe(1);
    expect(trash.has(id)).toBe(false);

    const third = trash.sweep();
    expect(third).not.toBe(first);
    await third;
    expect(batches - before).toBe(1);
  });

  test("the sweep drops a pointer whose content vanished", async () => {
    const context = await setup();
    const { documents, trash } = context;
    // delete still settling (young), then settled entry within its lifetime
    const young = await seedDocument(context);
    trash.add({ id: young.id, meta: young.meta, deletedAt: new Date().toISOString() });
    await documents.purge(young.id);
    const settled = await seedDocument(context);
    trash.add({
      id: settled.id,
      meta: settled.meta,
      deletedAt: new Date(Date.now() - TRASH_SETTLE_MS - 1000).toISOString(),
    });
    await documents.purge(settled.id);

    await trash.sweep();

    expect(trash.has(young.id)).toBe(false);
    expect(trash.has(settled.id)).toBe(false);
  });

  test("a settled entry within its lifetime stays in the trash", async () => {
    const context = await setup();
    const { backend, trash } = context;
    const { id, meta } = await seedDocument(context);
    trash.add({
      id,
      meta,
      deletedAt: new Date(Date.now() - TRASH_SETTLE_MS - 1000).toISOString(),
    });

    await trash.sweep();

    expect(trash.has(id)).toBe(true);
    expect(await backend.readDoc(id)).not.toBeNull();
  });

  test("the sweep drops an evicted id that became live without purging it", async () => {
    const context = await setup();
    const { backend, documents, storage, trash } = context;
    const { id, meta } = await seedDocument(context);
    trash.add({ id, meta, deletedAt: new Date(2025, 0, 1).toISOString() });
    for (let index = 0; index < MAX_TRASH; index += 1) {
      trash.add({
        id: `doc-${index}`,
        meta: fakeMeta(`doc-${index}`),
        deletedAt: new Date(2026, 0, index + 1).toISOString(),
      });
    }
    expect(readTrash(storage).evicted).toEqual([id]);
    expect(documents.readmit(id, meta)).toBe(true);

    await trash.sweep();

    expect(readTrash(storage).evicted).toEqual([]);
    expect(await backend.readDoc(id)).not.toBeNull();
    expect(documents.meta(id)).not.toBeNull();
  });

  test("restoring or purging an unknown id reports false and removes nothing", async () => {
    const context = await setup();
    const { trash } = context;
    const { id, meta } = await seedDocument(context);
    trash.add({ id, meta, deletedAt: AT });

    expect(await trash.restore("missing")).toBe(false);
    expect(await trash.purge("missing")).toBe(false);
    trash.remove("missing");

    expect(trash.has(id)).toBe(true);
    expect(await context.backend.readDoc(id)).not.toBeNull();
  });

  test("a restore that cannot write the index keeps the pointer", async () => {
    const context = await setup();
    const { storage, trash } = context;
    const { id, meta } = await seedDocument(context);
    trash.add({ id, meta, deletedAt: AT });
    storage.setItem(DOCS_INDEX_KEY, "not json");

    expect(await trash.restore(id)).toBe(false);

    expect(trash.has(id)).toBe(true);
    expect(await context.backend.readDoc(id)).not.toBeNull();
  });
});
