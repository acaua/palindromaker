import { describe, expect, test } from "vite-plus/test";

import { dayKey, isDayKey, previousDayKey } from "@/lib/local-day";

describe("local day keys", () => {
  test("use the local calendar day, not UTC", () => {
    expect(dayKey(new Date(2026, 8, 8, 23, 59))).toBe("2026-09-08");
    expect(dayKey(new Date(2026, 0, 5, 0, 0))).toBe("2026-01-05");
  });

  test("previousDayKey crosses months, years and leap days", () => {
    expect(previousDayKey("2026-03-01")).toBe("2026-02-28");
    expect(previousDayKey("2024-03-01")).toBe("2024-02-29");
    expect(previousDayKey("2026-01-01")).toBe("2025-12-31");
  });

  test("isDayKey accepts real dates only", () => {
    expect(isDayKey("2026-12-08")).toBe(true);
    expect(isDayKey("2024-02-29")).toBe(true);
    expect(isDayKey("2026-02-31")).toBe(false);
    expect(isDayKey("2026-2-8")).toBe(false);
    expect(isDayKey(42)).toBe(false);
  });
});
