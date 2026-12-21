import { describe, expect, test } from "vite-plus/test";

import { readByParam, readDocParam, readFromParam, validateHomeSearch } from "@/lib/source-doc";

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

describe("readByParam", () => {
  test("reads a Bluesky handle", () => {
    expect(readByParam("?by=ana.bsky.social")).toBe("ana.bsky.social");
  });

  test("ignores anything that is not a handle", () => {
    expect(readByParam("")).toBeNull();
    expect(readByParam("?by=ana")).toBeNull();
    expect(readByParam("?by=win%20a%20prize.com")).toBeNull();
    expect(readByParam(`?by=${"x".repeat(200)}.com`)).toBeNull();
  });
});

test("the home route keeps only its own params", () => {
  expect(validateHomeSearch({ from: "doc-1", by: 3, other: "x" })).toEqual({ from: "doc-1" });
});
