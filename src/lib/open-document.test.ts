import { describe, expect, test } from "vite-plus/test";

import { openAppEnvironment } from "@/lib/app-environment";
import { writeJournal } from "@/lib/journal";
import { createLocalDocument } from "@/lib/open-document";
import { textToDoc } from "@/lib/share-link";
import { revisionOfRaw } from "@/lib/stored-document";
import { MemoryStorage } from "@/test/storages";

const setup = () => {
  const storage = new MemoryStorage();
  return {
    storage,
    environment: openAppEnvironment({ storage, windowStorage: new MemoryStorage() }),
  };
};

describe("createLocalDocument", () => {
  test("indexes a previous pending document with readable text", async () => {
    const { environment } = setup();
    const previous = (await environment.documents.create({
      text: "keep me",
      index: false,
    }))!;
    environment.windowSession.write({ pendingDocId: previous, currentDocId: previous });

    expect(await createLocalDocument(environment, "next")).not.toBeNull();
    expect(environment.documents.meta(previous)).not.toBeNull();
    expect(await environment.documents.readText(previous)).toBe("keep me");
  });

  test("removes a previous pending document with no readable text", async () => {
    const { environment } = setup();
    const previous = (await environment.documents.create({ text: "", index: false }))!;
    environment.windowSession.write({ pendingDocId: previous, currentDocId: previous });

    expect(await createLocalDocument(environment, "next")).not.toBeNull();
    expect(environment.documents.meta(previous)).toBeNull();
    expect(await environment.documents.readText(previous)).toBeNull();
  });

  test("indexes an interrupted pending save from its journal", async () => {
    const { storage, environment } = setup();
    const previous = (await environment.documents.create({ text: "", index: false }))!;
    environment.windowSession.write({ pendingDocId: previous, currentDocId: previous });
    writeJournal(storage, previous, {
      id: previous,
      at: "2026-12-07T10:00:00.000Z",
      // the editor opened on the created record, so its save compared against
      // that revision; the recovery guard accepts exactly this
      base: revisionOfRaw(await environment.backend.readDoc(previous)),
      next: "rev-2",
      stored: {
        version: 2,
        revision: "rev-2",
        text: "journal text",
        doc: textToDoc("journal text"),
      },
    });

    expect(await createLocalDocument(environment, "next")).not.toBeNull();
    expect(environment.documents.meta(previous)).not.toBeNull();
    expect(await environment.documents.readText(previous)).toBe("journal text");
  });

  test("a stale pending journal does not overwrite the newer record", async () => {
    const { storage, environment } = setup();
    const previous = (await environment.documents.create({ text: "newer", index: false }))!;
    environment.windowSession.write({ pendingDocId: previous, currentDocId: previous });
    writeJournal(storage, previous, {
      id: previous,
      at: "2026-12-07T10:00:00.000Z",
      base: "older-rev",
      next: "older-next",
      stored: {
        version: 2,
        revision: "older-next",
        text: "older",
        doc: textToDoc("older"),
      },
    });

    expect(await createLocalDocument(environment, "next")).not.toBeNull();
    expect(await environment.documents.readText(previous)).toBe("newer");
    // the reading that was there still joins the library
    expect(environment.documents.meta(previous)).not.toBeNull();
  });

  test("never removes another window's pending document", async () => {
    const storage = new MemoryStorage();
    const windowA = openAppEnvironment({ storage, windowStorage: new MemoryStorage() });
    const windowB = openAppEnvironment({ storage, windowStorage: new MemoryStorage() });
    const pendingA = (await windowA.documents.create({ text: "", index: false }))!;
    windowA.windowSession.write({ pendingDocId: pendingA, currentDocId: pendingA });

    const createdB = await createLocalDocument(windowB, "next");
    expect(createdB).not.toBeNull();
    // window B's creation did not reap window A's still-open blank draft
    expect(windowB.windowSession.read().currentDocId).toBe(createdB);
    expect(windowA.windowSession.read().pendingDocId).toBe(pendingA);

    // window A's own next creation cleans up its own pending draft
    const createdA = await createLocalDocument(windowA, "later");
    expect(createdA).not.toBeNull();
    expect(await windowA.documents.readText(pendingA)).toBeNull();
  });

  test("records the new document as the window's current and pending pointer", async () => {
    const { environment } = setup();
    const id = await createLocalDocument(environment, "");

    expect(environment.windowSession.read()).toEqual({ currentDocId: id, pendingDocId: id });
  });
});
