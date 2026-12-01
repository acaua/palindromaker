import { describe, expect, test } from "vite-plus/test";

import { letterClasses } from "@/lib/letter-palette";

describe("letterClasses", () => {
  test("a center pair paints each half with its bracket", () => {
    expect(letterClasses({ center: "left" })).toBe("pm-center1 bg-blue-200");
    expect(letterClasses({ center: "right" })).toBe("pm-center2 bg-blue-200");
  });

  test("a lone center paints both halves at once", () => {
    expect(letterClasses({ center: "both" })).toBe("pm-center1 pm-center2 bg-blue-200");
  });

  test("a gap is the break colour", () => {
    expect(letterClasses({ gap: true })).toBe("bg-red-300");
  });

  test("the selected letter and its mirror keep distinct purples", () => {
    expect(letterClasses({ mirror: "pivot" })).toBe("bg-purple-200");
    expect(letterClasses({ mirror: "mirror" })).toBe("bg-purple-400");
    // a lone center is both at once, exactly as the editor paints it
    expect(letterClasses({ mirror: "both" })).toBe("bg-purple-200 bg-purple-400");
  });

  test("roles compose in a stable order", () => {
    expect(letterClasses({ center: "both", gap: true, mirror: "both" })).toBe(
      "pm-center1 pm-center2 bg-blue-200 bg-red-300 bg-purple-200 bg-purple-400",
    );
  });

  test("no role paints nothing", () => {
    expect(letterClasses()).toBe("");
  });
});
