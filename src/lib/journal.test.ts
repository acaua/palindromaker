import { describe, expect, test } from "vite-plus/test";

import { localBackend } from "@/lib/content-backend";
import { docRevisionKey, journalKey } from "@/lib/content-keys";
import { documentsFor } from "@/lib/documents";
import {
  clearJournal,
  clearJournalIfMatches,
  readJournal,
  recoverJournals,
  writeJournal,
} from "@/lib/journal";
import { textToDoc } from "@/lib/share-link";
import type { StoredDocument } from "@/lib/stored-document";
import { MemoryStorage } from "@/test/storages";

const AT = "2026-12-07T10:00:00.000Z";
const ID = "doc-1";

const stored = (text: string, revision = "rev-2"): StoredDocument => ({
  version: 2,
  revision,
  text,
  doc: textToDoc(text),
});

const makeJournal = (id: string, base: string | null, next = "rev-2") => ({
  id,
  at: AT,
  base,
  next,
  stored: stored("Level", next),
});

const setup = () => {
  const storage = new MemoryStorage();
  const backend = localBackend(storage);
  const documents = documentsFor(storage, backend);
  return { storage, backend, documents };
};

const seed = async (
  backend: ReturnType<typeof localBackend>,
  id: string,
  revision: string,
  text = "Before",
) => {
  expect(await backend.writeDoc(id, JSON.stringify(stored(text, revision)))).toBe("ok");
};

describe("the save journal", () => {
  test("round-trips per document and clears", () => {
    const { storage } = setup();
    writeJournal(storage, ID, makeJournal(ID, null));

    expect(readJournal(storage, ID)).toEqual(makeJournal(ID, null));
    clearJournal(storage, ID);
    expect(readJournal(storage, ID)).toBeNull();
  });

  test("invalid or foreign data is ignored", () => {
    const { storage } = setup();
    storage.setItem(journalKey(ID), "{");
    expect(readJournal(storage, ID)).toBeNull();
    storage.setItem(journalKey(ID), JSON.stringify({ id: ID, at: AT, next: "x", stored: {} }));
    expect(readJournal(storage, ID)).toBeNull();
  });

  test("recovers every journal and indexes the recovered document", async () => {
    const { storage, backend, documents } = setup();
    writeJournal(storage, ID, makeJournal(ID, null));

    const recovered = await recoverJournals(storage, backend, documents);

    expect(recovered).toHaveLength(1);
    expect(recovered[0]?.stored.text).toBe("Level");
    expect(readJournal(storage, ID)).toBeNull();
    expect(await backend.readDoc(ID)).toContain("Level");
    expect(storage.getItem(docRevisionKey(ID))).toBe("rev-2");
    // a first edit whose save never finished joins the library
    expect(documents.meta(ID)).toMatchObject({ preview: "Level", isPalindrome: true });
  });

  test("two documents recover independently", async () => {
    const { storage, backend, documents } = setup();
    writeJournal(storage, "one", { ...makeJournal("one", null), stored: stored("Noon") });
    writeJournal(storage, "two", { ...makeJournal("two", null), stored: stored("Level") });

    const recovered = await recoverJournals(storage, backend, documents);

    expect(recovered.map((journal) => journal.id).sort()).toEqual(["one", "two"]);
    expect(await backend.readDoc("one")).toContain("Noon");
    expect(await backend.readDoc("two")).toContain("Level");
    expect(documents.meta("one")).not.toBeNull();
    expect(documents.meta("two")).not.toBeNull();
  });

  test("recovers when the record revision is the base or the next stamp", async () => {
    for (const revision of ["rev-1", "rev-2"]) {
      const { storage, backend, documents } = setup();
      await seed(backend, ID, revision);
      writeJournal(storage, ID, makeJournal(ID, "rev-1"));

      expect(await recoverJournals(storage, backend, documents)).toHaveLength(1);
      expect(await backend.readDoc(ID)).toContain("Level");
    }
  });

  test("drops a stale journal when another tab owns a newer revision", async () => {
    const { storage, backend, documents } = setup();
    await seed(backend, ID, "rev-9");
    writeJournal(storage, ID, makeJournal(ID, "rev-1"));

    expect(await recoverJournals(storage, backend, documents)).toHaveLength(0);
    expect(readJournal(storage, ID)).toBeNull();
    expect(await backend.readDoc(ID)).toContain("Before");
    expect(documents.meta(ID)).toBeNull();
  });

  test("a failed recovery keeps the journal for the next load", async () => {
    const { storage, backend, documents } = setup();
    const failing = {
      ...backend,
      writeDoc: async () => "failed" as const,
    };
    writeJournal(storage, ID, makeJournal(ID, null));

    expect(await recoverJournals(storage, failing, documents)).toHaveLength(0);
    expect(readJournal(storage, ID)).not.toBeNull();
    expect(documents.meta(ID)).toBeNull();
  });

  test("clearing only on the matching save leaves a newer journal alone", () => {
    const { storage } = setup();
    writeJournal(storage, ID, { ...makeJournal(ID, null), at: "later" });

    clearJournalIfMatches(storage, ID, AT);
    expect(readJournal(storage, ID)).not.toBeNull();

    clearJournalIfMatches(storage, ID, "later");
    expect(readJournal(storage, ID)).toBeNull();
  });
});
