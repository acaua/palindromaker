import { describe, expect, test } from "vite-plus/test";

import { localBackend } from "@/lib/content-backend";
import { documentsFor } from "@/lib/documents";
import { saveDocument } from "@/lib/save-document";
import { versionsFor } from "@/lib/versions";
import { MemoryStorage } from "@/test/storages";

const setup = async () => {
  const storage = new MemoryStorage();
  const backend = localBackend(storage);
  const documents = documentsFor(storage, backend);
  const versions = versionsFor(backend);
  const id = await documents.create({ text: "Level", index: true });
  if (!id) throw new Error("document was not created");
  return { storage, backend, documents, versions, id };
};

describe("saveDocument", () => {
  test("starring keeps the reading as a pin and updates the version count", async () => {
    const { documents, versions, id } = await setup();

    expect(await saveDocument({ documents, versions }, { id })).toEqual({
      starred: true,
      kept: "saved",
    });

    expect((await versions.read(id)).state.entries).toMatchObject([
      { text: "Level", kind: "manual", pinned: true, palindromic: true },
    ]);
    expect(documents.meta(id)).toMatchObject({ starred: true, versionCount: 1 });
  });

  test("saving again is a no-op, not a duplicate version", async () => {
    const { documents, versions, id } = await setup();
    await saveDocument({ documents, versions }, { id });

    expect(await saveDocument({ documents, versions }, { id })).toEqual({
      starred: true,
      kept: "present",
    });
    expect((await versions.read(id)).state.entries).toHaveLength(1);
  });

  test("the editor's live text is used when it is passed", async () => {
    const { documents, versions, id } = await setup();

    await saveDocument({ documents, versions }, { id, text: "Noon" });
    expect((await versions.read(id)).state.entries[0]?.text).toBe("Noon");
  });

  test("a pin failure still saves the document", async () => {
    const { documents, versions, id } = await setup();
    const failing = {
      ...versions,
      append: async () => ({
        appended: false,
        count: 0,
        bytes: 0,
        failed: true,
        reason: "failed" as const,
      }),
    };

    expect(await saveDocument({ documents, versions: failing }, { id })).toEqual({
      starred: true,
      kept: "failed",
    });
    expect(documents.meta(id)?.starred).toBe(true);
  });

  test("a two-letter palindrome is kept", async () => {
    const { documents, versions, id } = await setup();
    await saveDocument({ documents, versions }, { id, text: "aa" });

    expect((await versions.read(id)).state.entries[0]).toMatchObject({
      text: "aa",
      pinned: true,
    });
  });

  test("a document that cannot be read is not starred or kept", async () => {
    const { documents, versions } = await setup();

    expect(await saveDocument({ documents, versions }, { id: "missing" })).toEqual({
      starred: false,
      kept: "skipped",
    });
  });
});
