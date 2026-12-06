import { describe, expect, test } from "vite-plus/test";

import { prefersReducedData } from "@/lib/network-info";

describe("prefersReducedData", () => {
  test("true only when the browser sets connection.saveData", () => {
    expect(prefersReducedData(undefined)).toBe(false);
    expect(prefersReducedData({})).toBe(false);
    expect(prefersReducedData({ connection: {} })).toBe(false);
    expect(prefersReducedData({ connection: { saveData: false } })).toBe(false);
    expect(prefersReducedData({ connection: { saveData: true } })).toBe(true);
  });
});
