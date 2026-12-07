import { describe, expect, test } from "vite-plus/test";

import { formatBytes } from "@/lib/format-bytes";

describe("formatBytes", () => {
  test("uses decimal units and the locale's number format", () => {
    expect(formatBytes(0, "en-US")).toBe("0 B");
    expect(formatBytes(999, "en-US")).toBe("999 B");
    expect(formatBytes(1_000, "en-US")).toBe("1 KB");
    expect(formatBytes(1_500_000, "en-US")).toBe("1.5 MB");
    expect(formatBytes(2_000_000_000, "en-US")).toBe("2 GB");
  });

  test("handles a missing or absurd estimate", () => {
    expect(formatBytes(Number.NaN, "en-US")).toBe("0 B");
    expect(formatBytes(-5, "en-US")).toBe("0 B");
  });
});
