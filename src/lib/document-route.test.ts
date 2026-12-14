import { describe, expect, test } from "vite-plus/test";

import { documentIdFromPathname } from "@/lib/document-route";

describe("documentIdFromPathname", () => {
  test("reads a generated document id without decoding", () => {
    expect(documentIdFromPathname("/d/6f1c4c95-1a7c-4f2e-9c2a-2f1f3f5a6b7c")).toBe(
      "6f1c4c95-1a7c-4f2e-9c2a-2f1f3f5a6b7c",
    );
  });

  test("returns empty outside a document path or without an id", () => {
    expect(documentIdFromPathname("/")).toBe("");
    expect(documentIdFromPathname("/saved")).toBe("");
    expect(documentIdFromPathname("/d")).toBe("");
    expect(documentIdFromPathname("/d/")).toBe("");
  });

  test("does not throw on a malformed percent segment", () => {
    expect(documentIdFromPathname("/d/abc%ZZ")).toBe("abc%ZZ");
  });
});
