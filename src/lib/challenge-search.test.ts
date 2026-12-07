import { describe, expect, test } from "vite-plus/test";

import { validateDailySearch, validateDocumentSearch } from "@/lib/challenge-search";

describe("challenge search params", () => {
  test("keeps a reasonable id", () => {
    expect(validateDailySearch({ c: "en-contains-moon" })).toEqual({ c: "en-contains-moon" });
    expect(validateDocumentSearch({ challenge: "en-contains-moon" })).toEqual({
      challenge: "en-contains-moon",
    });
  });

  test("drops a missing, empty or oversized value", () => {
    expect(validateDailySearch({})).toEqual({ c: undefined });
    expect(validateDailySearch({ c: "" })).toEqual({ c: undefined });
    expect(validateDailySearch({ c: "x".repeat(200) })).toEqual({ c: undefined });
    expect(validateDailySearch({ c: 42 })).toEqual({ c: undefined });
    expect(validateDocumentSearch({ challenge: ["en"] })).toEqual({ challenge: undefined });
  });
});
