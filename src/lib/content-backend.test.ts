import { IDBFactory } from "fake-indexeddb";
import { describe, expect, test } from "vite-plus/test";

import { localBackend, openContentBackend } from "@/lib/content-backend";
import { docKey, versionsKey } from "@/lib/content-keys";
import { MemoryStorage } from "@/test/storages";

const DOC = JSON.stringify({ version: 1, text: "Level" });
const VERSIONS = JSON.stringify({ version: 1, entries: [] });

class FailingKeyStorage extends MemoryStorage {
  failKey = "";

  override setItem(key: string, value: string): void {
    if (this.failKey !== "" && key.includes(this.failKey)) throw new Error("quota exceeded");
    super.setItem(key, value);
  }
}

describe("the localStorage backend", () => {
  test("reads and writes the legacy document and version keys", async () => {
    const storage = new MemoryStorage();
    const backend = localBackend(storage);

    expect(await backend.readDoc("one")).toBeNull();
    expect(await backend.writeDoc("one", DOC)).toBe(true);
    expect(storage.getItem(docKey("one"))).toBe(DOC);
    expect(await backend.readDoc("one")).toBe(DOC);

    expect(await backend.writeVersions("one", VERSIONS)).toBe(true);
    expect(await backend.readVersions("one")).toBe(VERSIONS);

    expect(await backend.removeDoc("one")).toBe(true);
    expect(await backend.removeVersions("one")).toBe(true);
    expect(await backend.readDoc("one")).toBeNull();
    expect(await backend.readVersions("one")).toBeNull();
  });

  test("clear removes content keys but not preferences or the index", async () => {
    const storage = new MemoryStorage();
    const backend = localBackend(storage);
    await backend.writeDoc("one", DOC);
    await backend.writeVersions("one", VERSIONS);
    storage.setItem("palindromaker:prefs:v1", "{}");
    storage.setItem("palindromaker:docs:v1", "{}");

    expect(await backend.clear()).toBe(true);
    expect(storage.getItem(docKey("one"))).toBeNull();
    expect(storage.getItem(versionsKey("one"))).toBeNull();
    expect(storage.getItem("palindromaker:prefs:v1")).not.toBeNull();
    expect(storage.getItem("palindromaker:docs:v1")).not.toBeNull();
  });

  test("a batch of writes rolls back when one key refuses", async () => {
    const storage = new FailingKeyStorage();
    const backend = localBackend(storage);

    expect(
      await backend.writeBatch([
        { id: "one", doc: DOC, versions: VERSIONS },
        { id: "two", doc: DOC, versions: VERSIONS },
      ]),
    ).toBe(true);

    storage.failKey = "versions:three";
    expect(
      await backend.writeBatch([
        { id: "one", doc: null },
        { id: "three", doc: DOC, versions: VERSIONS },
      ]),
    ).toBe(false);

    // the first write and the removal were rolled back
    expect(await backend.readDoc("one")).toBe(DOC);
    expect(await backend.readDoc("three")).toBeNull();
  });

  test("without storage every write reports failure", async () => {
    const backend = localBackend(null);
    expect(await backend.writeDoc("one", DOC)).toBe(false);
    expect(await backend.writeVersions("one", VERSIONS)).toBe(false);
    expect(await backend.removeDoc("one")).toBe(false);
    expect(await backend.clear()).toBe(false);
  });
});

describe("the IndexedDB backend", () => {
  const make = () => {
    const storage = new MemoryStorage();
    const backend = openContentBackend({ storage, factory: new IDBFactory() });
    return { storage, backend };
  };

  test("round-trips documents and versions through the stores", async () => {
    const { storage, backend } = make();

    expect(await backend.readDoc("one")).toBeNull();
    expect(await backend.writeDoc("one", DOC)).toBe(true);
    expect(await backend.writeVersions("one", VERSIONS)).toBe(true);
    expect(await backend.readDoc("one")).toBe(DOC);
    expect(await backend.readVersions("one")).toBe(VERSIONS);

    expect(await backend.removeDoc("one")).toBe(true);
    expect(await backend.removeVersions("one")).toBe(true);
    expect(await backend.readDoc("one")).toBeNull();
    expect(await backend.readVersions("one")).toBeNull();
    // writes never touch the legacy keys once IndexedDB is in use
    expect(storage.getItem(docKey("one"))).toBeNull();
  });

  test("reading a legacy key copies it across and removes the local copy", async () => {
    const { storage, backend } = make();
    storage.setItem(docKey("legacy"), DOC);
    storage.setItem(versionsKey("legacy"), VERSIONS);

    expect(await backend.readDoc("legacy")).toBe(DOC);
    expect(await backend.readVersions("legacy")).toBe(VERSIONS);
    expect(storage.getItem(docKey("legacy"))).toBeNull();
    expect(storage.getItem(versionsKey("legacy"))).toBeNull();
    // the copy is in IndexedDB now, so a second read still finds it
    expect(await backend.readDoc("legacy")).toBe(DOC);
  });

  test("a batch writes and deletes documents together", async () => {
    const { backend } = make();
    expect(
      await backend.writeBatch([
        { id: "one", doc: DOC, versions: VERSIONS },
        { id: "two", doc: DOC },
      ]),
    ).toBe(true);
    expect(await backend.readDoc("two")).toBe(DOC);

    expect(
      await backend.writeBatch([
        { id: "one", doc: null },
        { id: "two", versions: null },
      ]),
    ).toBe(true);
    expect(await backend.readDoc("one")).toBeNull();
    expect(await backend.readVersions("two")).toBeNull();
    expect(await backend.readDoc("two")).toBe(DOC);
  });

  test("clear empties both stores and the legacy keys", async () => {
    const { storage, backend } = make();
    await backend.writeDoc("one", DOC);
    await backend.writeVersions("one", VERSIONS);
    storage.setItem(docKey("legacy"), DOC);

    expect(await backend.clear()).toBe(true);
    expect(await backend.readDoc("one")).toBeNull();
    expect(await backend.readVersions("one")).toBeNull();
    expect(storage.getItem(docKey("legacy"))).toBeNull();
  });

  test("a storeless database is upgraded before it is used", async () => {
    const factory = new IDBFactory();
    const empty = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = factory.open("palindromaker:contents", 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    empty.close();

    const backend = openContentBackend({ storage: new MemoryStorage(), factory });
    expect(await backend.writeDoc("one", DOC)).toBe(true);
    expect(await backend.readDoc("one")).toBe(DOC);
  });

  test("a broken factory falls back to the legacy keys", async () => {
    const storage = new MemoryStorage();
    const broken = {
      open: () => {
        throw new Error("blocked");
      },
    } as unknown as IDBFactory;
    const backend = openContentBackend({ storage, factory: broken });

    expect(await backend.writeDoc("one", DOC)).toBe(true);
    expect(storage.getItem(docKey("one"))).toBe(DOC);
  });
});
