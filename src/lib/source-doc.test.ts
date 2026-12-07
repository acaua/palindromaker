import { describe, expect, test } from "vite-plus/test";

import { readDocParam, readFromParam } from "@/lib/source-doc";

describe("readFromParam", () => {
  test("reads a reasonable document id", () => {
    expect(readFromParam("?from=doc-1")).toBe("doc-1");
    expect(readFromParam("?tab=saved&from=p-abc")).toBe("p-abc");
  });

  test("ignores a missing, empty or absurdly long id", () => {
    expect(readFromParam("")).toBeNull();
    expect(readFromParam("?from=")).toBeNull();
    expect(readFromParam("?other=1")).toBeNull();
    expect(readFromParam(`?from=${"x".repeat(201)}`)).toBeNull();
  });

  test("reads the local document id", () => {
    expect(readDocParam("?doc=doc-1")).toBe("doc-1");
    expect(readDocParam("?from=one&doc=two")).toBe("two");
    expect(readDocParam("?doc=")).toBeNull();
    expect(readDocParam("")).toBeNull();
  });
});
