import { describe, expect, test, vi } from "vite-plus/test";

import { localBackend } from "@/lib/content-backend";
import { docRevisionKey, journalKey } from "@/lib/content-keys";
import { readJournal, writeJournal } from "@/lib/journal";
import { textToDoc } from "@/lib/share-link";
import { parseStoredDocument } from "@/lib/stored-document";
import type { StoredDocument } from "@/lib/stored-document";
import { recoverStoredDocuments, writeStoredDocument } from "@/lib/stored-write";
import { MemoryStorage } from "@/test/storages";

const AT = "2026-12-07T10:00:00.000Z";
const ID = "doc-1";
const NOW = () => AT;

const stored = (text: string, revision = "rev-2"): StoredDocument => ({
  version: 2,
  revision,
  text,
  doc: textToDoc(text),
});

const journal = (id: string, base: string | null, next = "rev-2") => ({
  id,
  at: AT,
  base,
  next,
  stored: stored("Level", next),
});

const setup = () => {
  const storage = new MemoryStorage();
  const backend = localBackend(storage);
  return { storage, backend, ctx: { storage, backend, now: NOW } };
};

const seed = async (
  backend: ReturnType<typeof localBackend>,
  id: string,
  revision: string,
  text = "Before",
) => {
  expect(await backend.writeDoc(id, JSON.stringify(stored(text, revision)))).toBe("ok");
};

describe("writeStoredDocument", () => {
  test("writes, announces the revision and clears its journal", async () => {
    const { storage, backend, ctx } = setup();

    const outcome = await writeStoredDocument(ctx, {
      id: ID,
      text: "Level",
      doc: textToDoc("Level"),
      base: null,
    });

    expect(outcome.status).toBe("written");
    if (outcome.status !== "written") return;
    expect(outcome.stored.text).toBe("Level");
    expect(parseStoredDocument((await backend.readDoc(ID)) ?? "")).toEqual(outcome.stored);
    expect(storage.getItem(docRevisionKey(ID))).toBe(outcome.stored.revision);
    expect(readJournal(storage, ID)).toBeNull();
  });

  test("journals before the write starts", async () => {
    const { storage, backend } = setup();
    const seen: Array<ReturnType<typeof readJournal>> = [];
    const observing = {
      ...backend,
      writeDoc: async (id: string, json: string, base?: string | null) => {
        seen.push(readJournal(storage, ID));
        return backend.writeDoc(id, json, base);
      },
    };

    await writeStoredDocument(
      { storage, backend: observing, now: NOW },
      { id: ID, text: "Level", doc: textToDoc("Level"), base: null },
    );

    expect(seen[0]).toMatchObject({ id: ID, at: AT, base: null });
    expect(seen[0]?.stored.text).toBe("Level");
  });

  test("a record that moved is a conflict and keeps the journal", async () => {
    const { storage, backend, ctx } = setup();
    await seed(backend, ID, "rev-9");

    const outcome = await writeStoredDocument(ctx, {
      id: ID,
      text: "Level",
      doc: textToDoc("Level"),
      base: "rev-1",
    });

    expect(outcome).toEqual({ status: "conflict", currentRevision: "rev-9" });
    expect(readJournal(storage, ID)).not.toBeNull();
    expect(storage.getItem(docRevisionKey(ID))).toBeNull();
  });

  test("a create that races an existing record is a conflict", async () => {
    const { backend, ctx } = setup();
    // the caller thought it was creating, but another tab got there first
    await seed(backend, ID, "rev-9");

    const outcome = await writeStoredDocument(ctx, {
      id: ID,
      text: "Level",
      doc: textToDoc("Level"),
      base: null,
    });

    expect(outcome).toEqual({ status: "conflict", currentRevision: "rev-9" });
  });

  test("a base against a missing record is a conflict with no revision", async () => {
    const { ctx } = setup();

    const outcome = await writeStoredDocument(ctx, {
      id: ID,
      text: "Level",
      doc: textToDoc("Level"),
      base: "rev-1",
    });

    expect(outcome).toEqual({ status: "conflict", currentRevision: null });
  });

  test("a refused write fails and keeps its journal", async () => {
    const { storage } = setup();
    const failing = { ...localBackend(storage), writeDoc: async () => "failed" as const };

    const outcome = await writeStoredDocument(
      { storage, backend: failing },
      { id: ID, text: "Level", doc: textToDoc("Level"), base: null },
    );

    expect(outcome).toEqual({ status: "failed" });
    expect(readJournal(storage, ID)).not.toBeNull();
  });

  test("blocked storage is unavailable", async () => {
    const outcome = await writeStoredDocument(
      { storage: null, backend: localBackend(null) },
      { id: ID, text: "Level", doc: textToDoc("Level"), base: null },
    );

    expect(outcome).toEqual({ status: "unavailable" });
  });
});

describe("recoverStoredDocuments", () => {
  test("finishes an interrupted save and hands the record over", async () => {
    const { storage, backend } = setup();
    writeJournal(storage, ID, journal(ID, null));
    const onRecovered = vi.fn();

    const entries = await recoverStoredDocuments({ storage, backend }, { onRecovered });

    expect(entries).toEqual([{ id: ID, status: "recovered" }]);
    expect(await backend.readDoc(ID)).toContain("Level");
    expect(storage.getItem(docRevisionKey(ID))).toBe("rev-2");
    expect(onRecovered).toHaveBeenCalledWith(ID, expect.objectContaining({ text: "Level" }));
    expect(readJournal(storage, ID)).toBeNull();
  });

  test("recovers when the record carries the base or the next revision", async () => {
    for (const revision of ["rev-1", "rev-2"]) {
      const { storage, backend } = setup();
      await seed(backend, ID, revision);
      writeJournal(storage, ID, journal(ID, "rev-1"));

      expect(await recoverStoredDocuments({ storage, backend })).toEqual([
        { id: ID, status: "recovered" },
      ]);
      expect(await backend.readDoc(ID)).toContain("Level");
    }
  });

  test("a newer record makes the journal stale", async () => {
    const { storage, backend } = setup();
    await seed(backend, ID, "rev-9");
    writeJournal(storage, ID, journal(ID, "rev-1"));
    const onRecovered = vi.fn();

    expect(await recoverStoredDocuments({ storage, backend }, { onRecovered })).toEqual([
      { id: ID, status: "stale" },
    ]);
    expect(readJournal(storage, ID)).toBeNull();
    expect(await backend.readDoc(ID)).toContain("Before");
    expect(onRecovered).not.toHaveBeenCalled();
  });

  test("a journal whose base record vanished is stale", async () => {
    // base is not null, so the save that wrote it was never the first one: the
    // record it belonged to has been removed (a delete tombstones the revision)
    const { storage, backend } = setup();
    writeJournal(storage, ID, journal(ID, "rev-1"));

    expect(await recoverStoredDocuments({ storage, backend })).toEqual([
      { id: ID, status: "stale" },
    ]);
    expect(await backend.readDoc(ID)).toBeNull();
  });

  test("a corrupt journal is removed and reported by its document id", async () => {
    const { storage, backend } = setup();
    storage.setItem(journalKey(ID), "{");

    expect(await recoverStoredDocuments({ storage, backend })).toEqual([
      { id: ID, status: "corrupt" },
    ]);
    expect(storage.getItem(journalKey(ID))).toBeNull();
  });

  test("a refused replay keeps the journal for the next sweep", async () => {
    const { storage } = setup();
    const failing = { ...localBackend(storage), writeDoc: async () => "failed" as const };
    writeJournal(storage, ID, journal(ID, null));

    expect(await recoverStoredDocuments({ storage, backend: failing })).toEqual([
      { id: ID, status: "failed" },
    ]);
    expect(readJournal(storage, ID)).not.toBeNull();
  });

  test("a journal whose document is live in another tab is left alone", async () => {
    const { storage, backend } = setup();
    writeJournal(storage, ID, journal(ID, null));
    const onRecovered = vi.fn();
    let live = true;

    expect(
      await recoverStoredDocuments(
        { storage, backend },
        { onRecovered, isLiveElsewhere: () => live },
      ),
    ).toEqual([{ id: ID, status: "live" }]);
    expect(readJournal(storage, ID)).not.toBeNull();
    expect(await backend.readDoc(ID)).toBeNull();
    expect(onRecovered).not.toHaveBeenCalled();

    // once the other tab is gone the next sweep recovers it
    live = false;
    expect(
      await recoverStoredDocuments({ storage, backend }, { isLiveElsewhere: () => live }),
    ).toEqual([{ id: ID, status: "recovered" }]);
    expect(await backend.readDoc(ID)).toContain("Level");
  });

  test("two documents recover independently", async () => {
    const { storage, backend } = setup();
    writeJournal(storage, "one", { ...journal("one", null), stored: stored("Noon") });
    writeJournal(storage, "two", { ...journal("two", null), stored: stored("Level") });

    const entries = await recoverStoredDocuments({ storage, backend });

    expect(entries.map((entry) => entry.id).sort()).toEqual(["one", "two"]);
    expect(await backend.readDoc("one")).toContain("Noon");
    expect(await backend.readDoc("two")).toContain("Level");
  });

  test("blocked storage recovers nothing", async () => {
    expect(await recoverStoredDocuments({ storage: null, backend: localBackend(null) })).toEqual(
      [],
    );
  });
});
