import { describe, expect, test } from "vite-plus/test";

import { communityNumberFromParam, validateCommunitySearch } from "@/lib/community/search";

describe("community search params", () => {
  test("keeps a reasonable raw selection string or parsed number", () => {
    expect(validateCommunitySearch({ community: "293" })).toEqual({ community: "293" });
    expect(validateCommunitySearch({ community: "abc" })).toEqual({ community: "abc" });
    expect(validateCommunitySearch({ community: 293 })).toEqual({ community: 293 });
    expect(validateCommunitySearch({ community: 293.5 })).toEqual({ community: 293.5 });
  });

  test("drops missing, empty, oversized or non-scalar values", () => {
    expect(validateCommunitySearch({})).toEqual({});
    expect(validateCommunitySearch({ community: "" })).toEqual({});
    expect(validateCommunitySearch({ community: "x".repeat(30) })).toEqual({});
    expect(validateCommunitySearch({ community: ["293"] })).toEqual({});
    expect(validateCommunitySearch({ community: Number.POSITIVE_INFINITY })).toEqual({});
  });

  test("parses only positive whole numbers", () => {
    expect(communityNumberFromParam("293")).toBe(293);
    expect(communityNumberFromParam(293)).toBe(293);
    expect(communityNumberFromParam(undefined)).toBeUndefined();
    expect(communityNumberFromParam("")).toBeUndefined();
    expect(communityNumberFromParam("abc")).toBeUndefined();
    expect(communityNumberFromParam("0")).toBeUndefined();
    expect(communityNumberFromParam(0)).toBeUndefined();
    expect(communityNumberFromParam("0293")).toBeUndefined();
    expect(communityNumberFromParam("293.5")).toBeUndefined();
    expect(communityNumberFromParam(293.5)).toBeUndefined();
    expect(communityNumberFromParam("999999999999999999999")).toBeUndefined();
  });
});
