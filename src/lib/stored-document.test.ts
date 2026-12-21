import { describe, expect, test } from "vite-plus/test";

import { localBackend } from "@/lib/content-backend";
import { docKey } from "@/lib/content-keys";
import { readRawDocument, readStoredDocument } from "@/lib/stored-document";
import { testSchema } from "@/test/schema";
import { MemoryStorage, ThrowingStorage } from "@/test/storages";

const DOC_ID = "test";
const KEY = docKey(DOC_ID);

describe("readStoredDocument", () => {
  test("returns null without storage, a key, or readable storage", async () => {
    expect(await readStoredDocument(localBackend(null), testSchema, DOC_ID)).toBeNull();
    expect(
      await readStoredDocument(localBackend(new MemoryStorage()), testSchema, DOC_ID),
    ).toBeNull();
    expect(
      await readStoredDocument(localBackend(new ThrowingStorage()), testSchema, DOC_ID),
    ).toBeNull();
  });

  test("rejects malformed, legacy-shaped and schema-invalid data", async () => {
    const broken = new MemoryStorage();
    broken.setItem(KEY, "{");
    expect(await readStoredDocument(localBackend(broken), testSchema, DOC_ID)).toBeNull();

    const legacy = new MemoryStorage();
    legacy.setItem(KEY, JSON.stringify({ type: "doc", content: [{ type: "paragraph" }] }));
    expect(await readStoredDocument(localBackend(legacy), testSchema, DOC_ID)).toBeNull();

    const invalid = new MemoryStorage();
    invalid.setItem(
      KEY,
      JSON.stringify({ version: 1, text: "x", doc: { type: "doc", content: [{ type: "bogus" }] } }),
    );
    expect(await readStoredDocument(localBackend(invalid), testSchema, DOC_ID)).toBeNull();
  });

  test("returns the stored text and doc", async () => {
    const storage = new MemoryStorage();
    const doc = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Ab, ba" }] }],
    };
    storage.setItem(KEY, JSON.stringify({ version: 2, revision: "rev-1", text: "Ab, ba", doc }));

    expect(await readStoredDocument(localBackend(storage), testSchema, DOC_ID)).toEqual({
      version: 2,
      revision: "rev-1",
      text: "Ab, ba",
      doc,
    });
  });
});

describe("readRawDocument", () => {
  test("returns schema-invalid and unreadable records verbatim without validating", async () => {
    const invalid = new MemoryStorage();
    const invalidRaw = JSON.stringify({
      version: 2,
      revision: "rev-bad",
      text: "x",
      doc: { type: "doc", content: [{ type: "bogus" }] },
    });
    invalid.setItem(KEY, invalidRaw);
    expect(await readStoredDocument(localBackend(invalid), testSchema, DOC_ID)).toBeNull();
    expect(await readRawDocument(localBackend(invalid), DOC_ID)).toBe(invalidRaw);

    const broken = new MemoryStorage();
    broken.setItem(KEY, "{not json");
    expect(await readStoredDocument(localBackend(broken), testSchema, DOC_ID)).toBeNull();
    expect(await readRawDocument(localBackend(broken), DOC_ID)).toBe("{not json");

    expect(await readRawDocument(localBackend(new MemoryStorage()), DOC_ID)).toBeNull();
  });
});
