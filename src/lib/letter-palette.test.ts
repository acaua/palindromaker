import { describe, expect, test } from "vite-plus/test";

import { GAP_CUE, MIRROR_CUE, OPEN_GAP_CUE, PIVOT_CUE, letterClasses } from "@/lib/letter-palette";

describe("letterClasses", () => {
  test("a center pair paints each half with its bracket", () => {
    expect(letterClasses({ center: "left" })).toBe("pm-center1 bg-blue-200");
    expect(letterClasses({ center: "right" })).toBe("pm-center2 bg-blue-200");
  });

  test("a lone center paints both halves at once", () => {
    expect(letterClasses({ center: "both" })).toBe("pm-center1 pm-center2 bg-blue-200");
  });

  test("a gap is the break colour with a wavy underline", () => {
    expect(letterClasses({ gap: true })).toBe(`bg-red-300 ${GAP_CUE}`);
    expect(GAP_CUE).toContain("decoration-wavy");
    expect(letterClasses({ gap: "open" })).toBe(`bg-amber-100 ${OPEN_GAP_CUE}`);
    expect(OPEN_GAP_CUE).toContain("decoration-dashed");
  });

  test("the selected letter and its mirror keep distinct backgrounds and underline shapes", () => {
    expect(letterClasses({ mirror: "pivot" })).toBe(`bg-purple-200 ${PIVOT_CUE}`);
    expect(letterClasses({ mirror: "mirror" })).toBe(`bg-purple-400 ${MIRROR_CUE}`);
    expect(PIVOT_CUE).not.toContain("decoration-dotted");
    expect(MIRROR_CUE).toContain("decoration-dotted");
    // a lone center is both at once, exactly as the editor paints it
    expect(letterClasses({ mirror: "both" })).toBe(
      `bg-purple-200 ${PIVOT_CUE} bg-purple-400 ${MIRROR_CUE}`,
    );
  });

  test("roles compose in a stable order", () => {
    expect(letterClasses({ center: "both", gap: true, mirror: "both" })).toBe(
      `pm-center1 pm-center2 bg-blue-200 bg-red-300 ${GAP_CUE} bg-purple-200 ${PIVOT_CUE} bg-purple-400 ${MIRROR_CUE}`,
    );
  });

  test("no role paints nothing", () => {
    expect(letterClasses()).toBe("");
  });
});
