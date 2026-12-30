import { describe, expect, test } from "vite-plus/test";

import { letterClasses } from "@/lib/letter-palette";

describe("letterClasses", () => {
  test("a letter takes the ink of its half", () => {
    expect(letterClasses({ ink: "first" })).toBe("letter-first");
    expect(letterClasses({ ink: "second" })).toBe("letter-second");
  });

  test("a center pair is one block of each ink, a lone center the first", () => {
    expect(letterClasses({ center: "left" })).toBe("letter-center-first");
    expect(letterClasses({ center: "right" })).toBe("letter-center-second");
    expect(letterClasses({ center: "both" })).toBe("letter-center-first");
  });

  test("a gap is open while writing and broken in a finished text", () => {
    expect(letterClasses({ gap: "open" })).toBe("letter-open");
    expect(letterClasses({ gap: "broken" })).toBe("letter-broken");
    expect(letterClasses({ gap: "broken", clash: true })).toBe("letter-broken letter-clash");
  });

  test("the caret's letter and its mirror are tinted and underlined differently", () => {
    expect(letterClasses({ ink: "first", mirror: "pivot" })).toBe(
      "letter-first letter-tint-first letter-pivot",
    );
    expect(letterClasses({ ink: "second", mirror: "mirror" })).toBe(
      "letter-second letter-tint-second letter-mirror",
    );
    // a lone center is its own mirror: the solid underline says it is chosen
    expect(letterClasses({ ink: "first", mirror: "both" })).toBe(
      "letter-first letter-tint-first letter-pivot",
    );
  });

  test("a solid center block is never tinted: its letter is white", () => {
    expect(letterClasses({ ink: "second", center: "right", mirror: "mirror" })).toBe(
      "letter-second letter-center-second letter-mirror",
    );
  });

  test("no role paints nothing", () => {
    expect(letterClasses()).toBe("");
  });
});
