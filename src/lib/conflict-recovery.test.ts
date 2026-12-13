import { describe, expect, test } from "vite-plus/test";

import {
  CONFLICT_TTL_MS,
  clearConflictCopy,
  conflictKey,
  readConflictCopy,
  writeConflictCopy,
} from "@/lib/conflict-recovery";
import type { JSONContent } from "@tiptap/core";
import { MemoryStorage } from "@/test/storages";

const DOC: JSONContent = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Level" }] }],
};
const AT = "2026-12-07T10:00:00.000Z";
const NOW = Date.parse(AT);

describe("conflict recovery", () => {
  test("round-trips a copy with its document", () => {
    const storage = new MemoryStorage();
    writeConflictCopy(storage, "doc", { text: "Level", doc: DOC }, AT);

    expect(readConflictCopy(storage, "doc", NOW)).toEqual({
      version: 1,
      at: AT,
      text: "Level",
      doc: DOC,
    });
  });

  test("empty text and missing storage write nothing", () => {
    const storage = new MemoryStorage();
    writeConflictCopy(storage, "doc", { text: "   ", doc: DOC }, AT);
    expect(readConflictCopy(storage, "doc", NOW)).toBeNull();

    writeConflictCopy(null, "doc", { text: "Level", doc: DOC }, AT);
    expect(readConflictCopy(null, "doc", NOW)).toBeNull();
  });

  test("a stale copy is ignored", () => {
    const storage = new MemoryStorage();
    writeConflictCopy(storage, "doc", { text: "Level", doc: DOC }, AT);

    expect(readConflictCopy(storage, "doc", NOW + CONFLICT_TTL_MS + 1)).toBeNull();
  });

  test("a copy the editor cannot render is ignored", () => {
    const storage = new MemoryStorage();
    storage.setItem(
      conflictKey("doc"),
      JSON.stringify({ version: 1, at: AT, text: "Level", doc: { type: "nope" } }),
    );

    expect(readConflictCopy(storage, "doc", NOW)).toBeNull();
  });

  test("malformed and future-shaped keys are ignored", () => {
    const storage = new MemoryStorage();
    storage.setItem(conflictKey("doc"), "{");
    expect(readConflictCopy(storage, "doc", NOW)).toBeNull();

    storage.setItem(
      conflictKey("doc"),
      JSON.stringify({ version: 2, at: AT, text: "Level", doc: DOC }),
    );
    expect(readConflictCopy(storage, "doc", NOW)).toBeNull();
  });

  test("clearing removes the key", () => {
    const storage = new MemoryStorage();
    writeConflictCopy(storage, "doc", { text: "Level", doc: DOC }, AT);
    clearConflictCopy(storage, "doc");

    expect(storage.getItem(conflictKey("doc"))).toBeNull();
  });
});
