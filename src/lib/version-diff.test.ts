import { describe, expect, test } from "vite-plus/test";

import { textChange, truncateChange } from "@/lib/version-diff";

describe("textChange", () => {
  test("finds an insertion, a deletion and a replacement", () => {
    expect(textChange("guitar", "guitar solo")).toEqual({ removed: "", added: " solo" });
    expect(textChange("guitar solo", "guitar")).toEqual({ removed: " solo", added: "" });
    expect(textChange("guitar", "spoon")).toEqual({ removed: "guitar", added: "spoon" });
    expect(textChange("spoon", "spoon")).toEqual({ removed: "", added: "" });
  });

  test("does not split astral characters", () => {
    expect(textChange("a😀b", "a😀c")).toEqual({ removed: "b", added: "c" });
  });
});

describe("truncateChange", () => {
  test("caps a long change preview", () => {
    expect(truncateChange("short", 10)).toBe("short");
    const truncated = truncateChange("x".repeat(20), 10);
    expect(Array.from(truncated)).toHaveLength(10);
    expect(truncated.endsWith("…")).toBe(true);
  });
});
