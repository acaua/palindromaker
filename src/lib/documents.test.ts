import { IDBFactory } from "fake-indexeddb";
import { describe, expect, test } from "vite-plus/test";

import { openContentBackend, localBackend } from "@/lib/content-backend";
import {
  DOCS_INDEX_KEY,
  MAX_DOCUMENTS,
  copyTitleOf,
  docKey,
  docTextFromJson,
  documentsFor,
  emptyIndex,
  parseIndex,
  previewOf,
  readIndex,
  recoverySinkFor,
} from "@/lib/documents";
import type { DocumentModel } from "@/lib/documents";
import { writeJournal } from "@/lib/journal";
import { textToDoc } from "@/lib/share-link";
import { recoverStoredDocuments } from "@/lib/stored-write";
import { testSchema } from "@/test/schema";
import { MemoryStorage } from "@/test/storages";
import { versionsFor, versionsKey } from "@/lib/versions";
import { TRASH_KEY, docRevisionKey, journalKey } from "@/lib/content-keys";

const AT = "2026-12-07T10:00:00.000Z";

const model = (index: number, overrides: Partial<DocumentModel> = {}): DocumentModel => ({
  id: `doc-${index}`,
  title: null,
  createdAt: AT,
  updatedAt: AT,
  starred: false,
  text: `note ${index}`,
  versions: [],
  ...overrides,
});

describe("index and preview", () => {
  test("a preview collapses whitespace and is capped", () => {
    expect(previewOf("  a   man,\n a plan ")).toBe("a man, a plan");
    expect(Array.from(previewOf("x".repeat(200)))).toHaveLength(120);
    expect(previewOf("x".repeat(200)).endsWith("…")).toBe(true);
  });

  test("preview length counts code points, not UTF-16 units", () => {
    // 70 astral letters are 140 UTF-16 units but only 70 characters, so
    // there is nothing to truncate and no ellipsis to add
    const astral = "𐐀".repeat(70);
    expect(previewOf(astral)).toBe(astral);

    const long = "𐐀".repeat(130);
    expect(Array.from(previewOf(long))).toHaveLength(120);
    expect(previewOf(long).endsWith("…")).toBe(true);
  });

  test("a corrupt or foreign index is reported, never silently rewritten", () => {
    const broken = new MemoryStorage();
    broken.setItem(DOCS_INDEX_KEY, "{");
    expect(readIndex(broken).corrupt).toBe(true);

    const wrong = new MemoryStorage();
    wrong.setItem(DOCS_INDEX_KEY, JSON.stringify({ version: 2, documents: [] }));
    expect(readIndex(wrong).corrupt).toBe(true);

    const healthy = new MemoryStorage();
    healthy.setItem(DOCS_INDEX_KEY, JSON.stringify({ version: 1, documents: [] }));
    expect(readIndex(healthy)).toMatchObject({ corrupt: false, raw: expect.any(String) });
  });

  test("parseIndex drops invalid and duplicate entries", () => {
    const parsed = parseIndex({
      version: 1,
      documents: [
        {
          id: "a",
          title: null,
          preview: "level",
          isPalindrome: true,
          letterCount: 5,
          textLength: 5,
          createdAt: AT,
          updatedAt: AT,
          starred: false,
          versionCount: 0,
          versionBytes: 0,
        },
        { id: "a", preview: "dupe", createdAt: AT, updatedAt: AT },
        { id: "bad", createdAt: "nope", updatedAt: AT },
      ],
    });

    expect(parsed?.documents.map((meta) => meta.id)).toEqual(["a"]);
  });
});

describe("documentsFor", () => {
  test("a pending document has content but no library entry", async () => {
    const storage = new MemoryStorage();
    const store = documentsFor(storage);
    const id = await store.create({ text: "Level", index: false });
    expect(id).not.toBeNull();

    expect(await store.readText(id!)).toBe("Level");
    expect(store.meta(id!)).toBeNull();
    expect(store.index().index.documents).toEqual([]);
  });

  test("a created document joins the index with its reading", async () => {
    const storage = new MemoryStorage();
    const store = documentsFor(storage);
    const id = await store.create({ text: "A man, a plan", index: true });
    expect(id).not.toBeNull();

    expect(store.meta(id!)).toMatchObject({
      preview: "A man, a plan",
      isPalindrome: false,
      letterCount: 9,
      starred: false,
      versionCount: 0,
    });
  });

  test("the first save indexes a pending document once it has letters", async () => {
    const storage = new MemoryStorage();
    const store = documentsFor(storage);
    const id = await store.create({ text: "", index: false });
    expect(id).not.toBeNull();

    store.updateFromEditor(id!, { text: "   ", isPalindrome: true });
    expect(store.meta(id!)).toBeNull();

    store.updateFromEditor(id!, { text: "Level", isPalindrome: true });
    expect(store.meta(id!)).toMatchObject({ preview: "Level", isPalindrome: true });
  });

  test("rename and star update the index", async () => {
    const storage = new MemoryStorage();
    const store = documentsFor(storage);
    const id = await store.create({ text: "Level", index: true });
    expect(id).not.toBeNull();

    expect(store.rename(id!, "  My level  ")).toMatchObject({ title: "My level" });
    expect(await store.setStarred(id!, true)).toBe(true);
    expect(store.meta(id!)).toMatchObject({ title: "My level", starred: true });

    expect(store.rename(id!, "   ")).toMatchObject({ title: null });
  });

  test("remove returns a snapshot that restore puts back with its versions", async () => {
    const storage = new MemoryStorage();
    const store = documentsFor(storage);
    const id = await store.create({ text: "Level", index: true });
    expect(id).not.toBeNull();
    storage.setItem(
      versionsKey(id!),
      JSON.stringify({ version: 1, entries: [{ id: "v", text: "Level", at: AT, kind: "auto" }] }),
    );

    const snapshot = await store.remove(id!);
    expect(snapshot?.id).toBe(id);
    expect(store.meta(id!)).toBeNull();
    expect(await store.readText(id!)).toBeNull();
    expect(storage.getItem(versionsKey(id!))).toBeNull();

    expect(await store.restore(snapshot!)).toBe(true);
    expect(store.meta(id!)).toMatchObject({ starred: false });
    expect(await store.readText(id!)).toBe("Level");
    expect(storage.getItem(versionsKey(id!))).toContain("Level");
  });

  test("unindex keeps the content for the trash and readmit puts it back", async () => {
    const storage = new MemoryStorage();
    const store = documentsFor(storage);
    const id = (await store.create({ text: "Level", index: true }))!;

    const snapshot = await store.unindex(id);
    expect(snapshot?.id).toBe(id);
    expect(store.meta(id)).toBeNull();
    expect(await store.readText(id)).toBe("Level");

    expect(store.readmit(id, snapshot!.meta!)).toBe(true);
    expect(store.meta(id)).toMatchObject({ id, starred: false });
    expect(await store.readText(id)).toBe("Level");
  });

  test("version counts are mirrored into the index", async () => {
    const storage = new MemoryStorage();
    const store = documentsFor(storage);
    const id = (await store.create({ text: "Level", index: true }))!;

    store.updateVersionMeta(id, { count: 3, bytes: 15 });
    expect(store.meta(id)).toMatchObject({ versionCount: 3, versionBytes: 15 });
  });

  test("markBackedUp records the moment", async () => {
    const storage = new MemoryStorage();
    const store = documentsFor(storage);
    await store.create({ text: "Level", index: true });

    expect(store.markBackedUp(AT)).toBe(true);
    expect(store.index().index.lastBackupAt).toBe(AT);
  });

  test("search reads the full text, not only the preview", async () => {
    const storage = new MemoryStorage();
    const store = documentsFor(storage);
    const text = `${"x".repeat(150)} hidden needle`;
    const id = (await store.create({ text, index: true }))!;

    expect(previewOf(text)).not.toContain("needle");
    expect(await store.search("needle")).toEqual(new Set([id]));
    expect(await store.search("missing")).toEqual(new Set());
    expect(await store.search("")).toEqual(new Set());
  });

  test("listModels reads the text and timeline of every indexed document", async () => {
    const storage = new MemoryStorage();
    const store = documentsFor(storage);
    const id = (await store.create({ text: "Level", index: true }))!;
    storage.setItem(
      versionsKey(id),
      JSON.stringify({ version: 1, entries: [{ id: "v", text: "Level", at: AT, kind: "auto" }] }),
    );

    const models = await store.listModels();
    expect(models).toHaveLength(1);
    expect(models[0]).toMatchObject({
      id,
      text: "Level",
      versions: [expect.objectContaining({ text: "Level" })],
    });
  });

  test("importAll writes documents, versions and the index in one transaction", async () => {
    const storage = new MemoryStorage();
    const store = documentsFor(storage);

    expect(
      await store.importAll([model(1, { starred: true }), model(2, { text: "Noon" })], AT),
    ).toBe(true);

    expect(await store.readText("doc-1")).toBe("note 1");
    expect(store.meta("doc-1")).toMatchObject({ starred: true });
    expect(await store.readText("doc-2")).toBe("Noon");
  });

  test("the document cap prunes the oldest unstarred document and its keys", async () => {
    const storage = new MemoryStorage();
    const store = documentsFor(storage);
    const models = Array.from({ length: MAX_DOCUMENTS + 2 }, (_, index) =>
      model(index, {
        updatedAt: new Date(2026, 0, index + 1).toISOString(),
        starred: index === MAX_DOCUMENTS + 1,
      }),
    );

    expect(await store.importAll(models, AT)).toBe(true);

    const index = store.index().index;
    expect(index.documents).toHaveLength(MAX_DOCUMENTS);
    expect(index.documents.some((meta) => meta.id === "doc-0")).toBe(false);
    expect(storage.getItem(docKey("doc-0"))).toBeNull();
    expect(index.documents.some((meta) => meta.id === `doc-${MAX_DOCUMENTS + 1}`)).toBe(true);
  });

  test("the cap purge removes the pruned body from IndexedDB", async () => {
    const storage = new MemoryStorage();
    const backend = openContentBackend({ storage, factory: new IDBFactory() });
    const store = documentsFor(storage, backend);
    const models = Array.from({ length: MAX_DOCUMENTS + 1 }, (_, index) =>
      model(index, { updatedAt: new Date(2026, 0, index + 1).toISOString() }),
    );

    expect(await store.importAll(models, AT)).toBe(true);
    expect(store.meta("doc-0")).toBeNull();
    // commit() purges after the synchronous index write; give the backend a
    // turn before asserting
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(await backend.readDoc("doc-0")).toBeNull();
    expect(await backend.readVersions("doc-0")).toBeNull();
    expect(await backend.readDoc("doc-1")).not.toBeNull();
  });

  test("a stale journal cannot resurrect a deleted document", async () => {
    const storage = new MemoryStorage();
    const backend = localBackend(storage);
    const store = documentsFor(storage, backend);
    const id = (await store.create({ text: "Level", index: true }))!;
    await store.unindex(id);
    // simulate a journal that was written before the delete but survived it
    writeJournal(storage, id, {
      id,
      at: AT,
      base: null,
      next: "rev-2",
      stored: { version: 2, revision: "rev-2", text: "Level", doc: textToDoc("Level") },
    });

    expect(
      await recoverStoredDocuments({ storage, backend }, { onRecovered: recoverySinkFor(store) }),
    ).toEqual([{ id, status: "stale" }]);
    expect(store.meta(id)).toBeNull();
    expect(await backend.readDoc(id)).toContain("Level");
  });

  test("an undo never prunes the document it restores", async () => {
    const storage = new MemoryStorage();
    const store = documentsFor(storage);
    const models = Array.from({ length: MAX_DOCUMENTS }, (_, index) =>
      model(index, { updatedAt: new Date(2026, 0, index + 1).toISOString() }),
    );
    expect(await store.importAll(models, AT)).toBe(true);

    const snapshot = await store.remove("doc-0");
    expect(snapshot).not.toBeNull();
    // refill the freed slot with a newer document before the undo
    expect(await store.importAll([model(999, { updatedAt: "2026-12-01T00:00:00.000Z" })], AT)).toBe(
      true,
    );
    expect(store.meta("doc-999")).not.toBeNull();

    expect(await store.restore(snapshot!)).toBe(true);
    expect(store.meta("doc-0")).not.toBeNull();
  });

  test("clear removes the document and version keys, even with a corrupt index", async () => {
    const storage = new MemoryStorage();
    storage.setItem(DOCS_INDEX_KEY, "{broken");
    storage.setItem(docKey("orphan"), JSON.stringify({ version: 1, text: "Level" }));
    storage.setItem(versionsKey("orphan"), "{}");
    storage.setItem(docRevisionKey("orphan"), "rev");
    storage.setItem(journalKey("orphan"), "{}");
    storage.setItem(journalKey("other"), "{}");
    storage.setItem("palindromaker:conflict:orphan:v1", "{}");
    storage.setItem(TRASH_KEY, "{}");
    storage.setItem("palindromaker:prefs:v1", "{}");

    expect(await documentsFor(storage).clear()).toBe(true);
    expect(storage.getItem(DOCS_INDEX_KEY)).toBeNull();
    expect(storage.getItem(TRASH_KEY)).toBeNull();
    expect(storage.getItem(docKey("orphan"))).toBeNull();
    expect(storage.getItem(versionsKey("orphan"))).toBeNull();
    expect(storage.getItem(docRevisionKey("orphan"))).toBeNull();
    expect(storage.getItem("palindromaker:conflict:orphan:v1")).toBeNull();
    expect(storage.getItem(journalKey("orphan"))).toBeNull();
    expect(storage.getItem(journalKey("other"))).toBeNull();
    // preferences are not part of the library
    expect(storage.getItem("palindromaker:prefs:v1")).not.toBeNull();
  });

  test("creating a document at the cap protects the one being left", async () => {
    const storage = new MemoryStorage();
    const store = documentsFor(storage);
    const models = Array.from({ length: MAX_DOCUMENTS }, (_, index) =>
      model(index, { updatedAt: new Date(2026, 0, index + 1).toISOString() }),
    );
    expect(await store.importAll(models, AT)).toBe(true);

    const id = (await store.create({ text: "new", index: true, protectId: "doc-0" }))!;

    expect(store.meta("doc-0")).not.toBeNull();
    expect(store.meta("doc-1")).toBeNull();
    expect(store.meta(id)).not.toBeNull();
    expect(store.index().index.documents).toHaveLength(MAX_DOCUMENTS);
  });

  test("a corrupt index refuses writes until it is reset", async () => {
    const storage = new MemoryStorage();
    storage.setItem(DOCS_INDEX_KEY, "{broken");
    const store = documentsFor(storage);

    expect(store.rename("doc", "x")).toBeNull();
    expect(await store.setStarred("doc", true)).toBe(false);
    expect(store.updateFromEditor("doc", { text: "Level", isPalindrome: true })).toBeUndefined();
    expect(storage.getItem(DOCS_INDEX_KEY)).toBe("{broken");

    expect(store.reset()).toBe(true);
    expect(readIndex(storage).corrupt).toBe(false);
    expect(readIndex(storage).index).toEqual(emptyIndex());
  });

  test("read validates the schema; docTextFromJson extracts the reading", async () => {
    const storage = new MemoryStorage();
    const store = documentsFor(storage);
    const id = (await store.create({ text: "A b, b a", index: true }))!;

    expect((await store.read(id, testSchema))?.text).toBe("A b, b a");
    expect(docTextFromJson(testSchema, textToDoc("A b, b a"))).toBe("A b, b a");
    expect(docTextFromJson(testSchema, { type: "doc", content: [{ type: "bogus" }] })).toBeNull();
    expect(docTextFromJson(testSchema, null)).toBeNull();
    expect(await store.read("missing", testSchema)).toBeNull();
  });
});

describe("createCopy", () => {
  test("writes a journaled draft copy with its title and a fresh timeline", async () => {
    const storage = new MemoryStorage();
    const backend = localBackend(storage);
    const store = documentsFor(storage, backend);
    const created = await store.createCopy({
      id: "copy-1",
      text: "A man, a plan",
      doc: textToDoc("A man, a plan"),
      title: "My doc (copy)",
    });

    expect(created).toMatchObject({ id: "copy-1", revision: expect.any(String) });
    expect(await store.readText("copy-1")).toBe("A man, a plan");
    expect(store.meta("copy-1")).toMatchObject({
      id: "copy-1",
      title: "My doc (copy)",
      starred: false,
      versionCount: 0,
    });
    expect(await store.read("copy-1", testSchema)).toMatchObject({
      revision: created?.revision,
      text: "A man, a plan",
    });
    // announced under its own revision key, with the journal already cleared
    expect(storage.getItem(docRevisionKey("copy-1"))).toBe(created?.revision);
    expect(storage.getItem(journalKey("copy-1"))).toBeNull();
    expect((await versionsFor(backend).read("copy-1")).state.entries).toEqual([]);
  });

  test("a failed write indexes nothing and an untitled copy stays untitled", async () => {
    const storage = new MemoryStorage();
    const failing = { ...localBackend(storage), writeDoc: async () => "failed" as const };
    const store = documentsFor(storage, failing);
    expect(
      await store.createCopy({ id: "c", text: "Level", doc: textToDoc("Level"), title: null }),
    ).toBeNull();
    expect(store.meta("c")).toBeNull();

    const good = documentsFor(storage, localBackend(storage));
    await good.createCopy({ id: "d", text: "Level", doc: textToDoc("Level"), title: "   " });
    expect(good.meta("d")?.title).toBeNull();
  });

  test("copyTitleOf appends the suffix only to a titled source", () => {
    expect(copyTitleOf("My doc", "(copy)")).toBe("My doc (copy)");
    expect(copyTitleOf("  ", "(copy)")).toBeNull();
    expect(copyTitleOf(null, "(copy)")).toBeNull();
  });
});
