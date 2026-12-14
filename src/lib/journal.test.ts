import { describe, expect, test } from "vite-plus/test";

import {
  journalIdOf,
  clearJournal,
  clearJournalIfMatches,
  readJournal,
  writeJournal,
} from "@/lib/journal";
import { journalKey } from "@/lib/content-keys";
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
  return { storage };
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

  test("clearing only on the matching save leaves a newer journal alone", () => {
    const { storage } = setup();
    writeJournal(storage, ID, { ...makeJournal(ID, null), at: "later", next: "rev-3" });

    clearJournalIfMatches(storage, ID, AT, "rev-3");
    expect(readJournal(storage, ID)).not.toBeNull();

    // same timestamp, different revision: another write owns this journal
    clearJournalIfMatches(storage, ID, "later", "rev-2");
    expect(readJournal(storage, ID)).not.toBeNull();

    clearJournalIfMatches(storage, ID, "later", "rev-3");
    expect(readJournal(storage, ID)).toBeNull();
  });

  test("names the document a key belongs to", () => {
    expect(journalIdOf(journalKey(ID))).toBe(ID);
    expect(journalIdOf("palindromaker:docs:v1")).toBe("palindromaker:docs:v1");
  });
});
