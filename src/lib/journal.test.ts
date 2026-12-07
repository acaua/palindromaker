import { describe, expect, test } from "vite-plus/test";

import { localBackend } from "@/lib/content-backend";
import { docRevisionKey, JOURNAL_KEY } from "@/lib/content-keys";
import type { StoredDocument } from "@/lib/documents";
import {
  clearJournal,
  clearJournalIfMatches,
  readJournal,
  recoverJournal,
  writeJournal,
} from "@/lib/journal";
import { textToDoc } from "@/lib/share-link";
import { MemoryStorage } from "@/test/storages";

const AT = "2026-12-07T10:00:00.000Z";
const ID = "doc-1";
const stored = (text: string): StoredDocument => ({
  version: 1,
  text,
  doc: textToDoc(text),
});

const makeJournal = (base: string | null, next = "rev-2") => ({
  id: ID,
  at: AT,
  base,
  next,
  stored: stored("Level"),
});

describe("the save journal", () => {
  test("round-trips and clears", () => {
    const storage = new MemoryStorage();
    writeJournal(storage, makeJournal(null));

    expect(readJournal(storage)).toEqual(makeJournal(null));
    clearJournal(storage);
    expect(readJournal(storage)).toBeNull();
  });

  test("invalid or foreign data is ignored", () => {
    const storage = new MemoryStorage();
    storage.setItem(JOURNAL_KEY, "{");
    expect(readJournal(storage)).toBeNull();
    storage.setItem(JOURNAL_KEY, JSON.stringify({ id: ID, at: AT, next: "x", stored: {} }));
    expect(readJournal(storage)).toBeNull();
  });

  test("recovers a journal when no other tab has advanced the revision", async () => {
    const storage = new MemoryStorage();
    const backend = localBackend(storage);
    writeJournal(storage, makeJournal(null));

    const recovered = await recoverJournal(storage, backend);

    expect(recovered?.stored.text).toBe("Level");
    expect(readJournal(storage)).toBeNull();
    expect(await backend.readDoc(ID)).toContain("Level");
    expect(storage.getItem(docRevisionKey(ID))).toBe("rev-2");
  });

  test("recovers when the revision is the base or the next stamp", async () => {
    for (const revision of ["rev-1", "rev-2"]) {
      const storage = new MemoryStorage();
      const backend = localBackend(storage);
      storage.setItem(docRevisionKey(ID), revision);
      writeJournal(storage, makeJournal("rev-1"));

      expect(await recoverJournal(storage, backend)).not.toBeNull();
      expect(await backend.readDoc(ID)).toContain("Level");
    }
  });

  test("drops a stale journal when another tab owns a newer revision", async () => {
    const storage = new MemoryStorage();
    const backend = localBackend(storage);
    storage.setItem(docRevisionKey(ID), "rev-9");
    writeJournal(storage, makeJournal("rev-1"));

    expect(await recoverJournal(storage, backend)).toBeNull();
    expect(readJournal(storage)).toBeNull();
    expect(await backend.readDoc(ID)).toBeNull();
  });

  test("a failed recovery keeps the journal for the next load", async () => {
    const storage = new MemoryStorage();
    const backend = {
      ...localBackend(storage),
      writeDoc: async () => false,
    };
    writeJournal(storage, makeJournal(null));

    expect(await recoverJournal(storage, backend)).toBeNull();
    expect(readJournal(storage)).not.toBeNull();
  });

  test("clearing only on the matching save leaves a newer journal alone", () => {
    const storage = new MemoryStorage();
    writeJournal(storage, { ...makeJournal(null), at: "later" });

    clearJournalIfMatches(storage, AT);
    expect(readJournal(storage)).not.toBeNull();

    clearJournalIfMatches(storage, "later");
    expect(readJournal(storage)).toBeNull();
  });
});
