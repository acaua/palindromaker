import { describe, expect, test } from "vite-plus/test";

import { CARD_FORMATS, CARD_LINE_HEIGHT, arcsFit, buildShareCard } from "@/lib/share-card";
import type { CardFormat, CardLine, CardLook, CardQrInput, ShareCardModel } from "@/lib/share-card";

// a deterministic stand-in for the canvas measureText: 0.6em per code point
const measure = (text: string, font: string): number => {
  const size = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 16);
  return Array.from(text).length * size * 0.6;
};

const qr = (size = 25): CardQrInput => ({
  matrix: Array.from({ length: size }, () => Array.from({ length: size }, () => false)),
});

const FORMATS: CardFormat[] = ["portrait", "landscape"];
const LOOKS: CardLook[] = ["fold", "poster", "arcs"];
const EVA = "Eva, can I stab bats in a cave?";
const DRAW =
  "Draw no evil, live: was I? Are we not drawn onward, we few, drawn onward to new era? I saw evil. Live onward.";

const card = (text: string, look: CardLook = "fold", format: CardFormat = "portrait") =>
  buildShareCard({ text, look, format, measure });

const textOf = (line: CardLine): string => line.runs.map((run) => run.text).join("");
const textsOf = (model: ShareCardModel): string[] => model.lines.map(textOf);
const centers = (model: ShareCardModel): string[] =>
  model.lines.flatMap((line) => line.runs.filter((run) => run.center).map((run) => run.text));
const bottomOf = (line: CardLine): number => line.y + line.fontSize * CARD_LINE_HEIGHT;

// what is above, on and below the fold
const sides = (model: ShareCardModel) => {
  const { lines, foldLine } = model;
  const fold = model.fold!;
  const others = lines.filter((_, index) => index !== foldLine);
  return {
    above: others.filter((line) => bottomOf(line) <= fold + 0.01).map(textOf),
    center: foldLine === null ? null : textOf(lines[foldLine]),
    below: others.filter((line) => line.y >= fold - 0.01).map(textOf),
  };
};

describe("buildShareCard", () => {
  test("uses the two social formats' exact pixel sizes", () => {
    for (const look of LOOKS) {
      const portrait = card("A grama é amarga", look);
      const landscape = card("A grama é amarga", look, "landscape");
      expect([portrait.width, portrait.height]).toEqual([1080, 1350]);
      expect([landscape.width, landscape.height]).toEqual([1200, 630]);
    }
  });

  test("keeps every run inside the card's margins", () => {
    for (const format of FORMATS) {
      for (const look of LOOKS) {
        for (const text of ["Ana", "A man, a plan, a canal, Panama", "a".repeat(120)]) {
          const { padX, padY, width, height } = CARD_FORMATS[format];
          for (const line of card(text, look, format).lines) {
            expect(line.y).toBeGreaterThanOrEqual(padY - 0.01);
            expect(bottomOf(line)).toBeLessThanOrEqual(height - padY);
            for (const run of line.runs) {
              expect(run.x).toBeGreaterThanOrEqual(padX);
              expect(run.x + run.width).toBeLessThanOrEqual(width - padX + 0.01);
            }
          }
        }
      }
    }
  });

  test("a short text is set large, and one word larger still", () => {
    const { maxFont, maxWordFont } = CARD_FORMATS.portrait;
    expect(card("step on no pets").fontSize).toBe(maxFont);
    expect(card("Ana").fontSize).toBe(maxWordFont);
    expect(card(DRAW).fontSize).toBeLessThan(maxFont);
  });

  test("an empty text still produces a card shell", () => {
    for (const look of LOOKS) expect(card("  \n\n  ", look).lines).toEqual([]);
  });

  test("a text of nothing but tiny paragraphs still shows", () => {
    const text = Array.from({ length: 660 }, () => "a").join("\n\n");
    for (const look of ["fold", "poster"] as const) {
      expect(card(text, look, "landscape").lines.length).toBeGreaterThan(0);
    }
  });
});

describe("the fold", () => {
  test("a pair inside a word puts the word on the fold, a quarter larger", () => {
    const model = card("never odd or even");

    expect(sides(model)).toEqual({ above: ["never"], center: "odd", below: ["or even"] });
    expect(centers(model)).toEqual(["d", "d"]);
    const line = model.lines[model.foldLine!];
    expect(line.fontSize).toBeCloseTo(model.fontSize * 1.25);
    expect((line.y + bottomOf(line)) / 2).toBeCloseTo(model.height / 2);
  });

  test("a lone center does the same, whatever its accent or punctuation", () => {
    expect(sides(card("A grama é amarga"))).toEqual({
      above: ["A grama"],
      center: "é",
      below: ["amarga"],
    });
    const long = card(DRAW);
    expect(sides(long).center).toBe("few,");
    expect(centers(long)).toEqual(["f"]);
    expect(long.lines[long.foldLine!].fontSize).toBeCloseTo(long.fontSize * 1.4);
  });

  test("a center between words lets the fold run between the lines", () => {
    const model = card("No lemon, no melon");

    expect(model.foldLine).toBeNull();
    expect(sides(model).above.at(-1)).toMatch(/lemon,$/);
    expect(sides(model).below[0]).toMatch(/^no/);
    expect(centers(model)).toEqual(["n", "n"]);
    expect(new Set(model.lines.map((line) => line.fontSize)).size).toBe(1);
  });

  test("punctuation between the center words stays above", () => {
    expect(sides(card("step on — no pets")).above.join(" ")).toBe("step on —");
  });

  test("a line break does not move the fold", () => {
    expect(sides(card("never\nodd or\neven"))).toEqual(sides(card("never odd or even")));
    expect(sides(card("ab\n\nba"))).toEqual({ above: ["ab"], center: null, below: ["ba"] });
  });

  test("a very long center word shrinks to fit, never below the rest", () => {
    const word = "abcdefghijklmnonmlkjihgfedcba";
    for (const format of FORMATS) {
      const { width, padX } = CARD_FORMATS[format];
      const model = card(`xy ${word} yx`, "fold", format);
      const line = model.lines[model.foldLine!];
      expect(textOf(line)).toBe(word);
      expect(line.width).toBeLessThanOrEqual(width - padX * 2);
      expect(line.fontSize).toBeGreaterThanOrEqual(model.fontSize);
      expect(line.fontSize).toBeLessThan(model.fontSize * 1.25);
    }
  });

  test("a one-word palindrome sits alone on the fold", () => {
    const model = card("level");

    expect(sides(model)).toEqual({ above: [], center: "level", below: [] });
    expect(centers(model)).toEqual(["v"]);
  });

  test("uneven halves each fill their own side of a fixed fold", () => {
    // the same letters, spread out on one side only
    for (const format of FORMATS) {
      const model = card(`${"a — ".repeat(40)}c ${"aaaa ".repeat(10)}`, "fold", format);
      const { above, below, center } = sides(model);
      expect(model.fold).toBe(model.height / 2);
      expect(center).toBe("c");
      expect(above.length).toBeGreaterThan(below.length);
      expect(above.length + below.length + 1).toBe(model.lines.length);
    }
  });

  test("breaks no word that fits on a line", () => {
    for (const format of FORMATS) {
      for (const text of [EVA, DRAW, "never odd or even"]) {
        for (const look of ["fold", "poster"] as const) {
          expect(textsOf(card(text, look, format)).join(" ")).toBe(text);
        }
      }
    }
  });

  test("text without spaces keeps only its center letters on the fold", () => {
    const model = card("a".repeat(300));

    expect(sides(model).center).toBe("aa");
    expect(sides(model).above.join("")).toHaveLength(149);
    expect(sides(model).below.join("")).toHaveLength(149);
  });
});

describe("poster", () => {
  test("writes each half in its ink, with the center on blocks", () => {
    const runs = card("never odd or even", "poster").lines.flatMap((line) => line.runs);

    expect(runs.filter((run) => run.center).map((run) => [run.text, run.ink])).toEqual([
      ["d", "first"],
      ["d", "second"],
    ]);
    expect(runs.find((run) => run.text.includes("never"))?.ink).toBe("first");
    expect(runs.find((run) => run.text.includes("even"))?.ink).toBe("second");
  });

  test("joins single line breaks and keeps blank lines as paragraphs", () => {
    const tall = card("ab\n\nba", "poster");
    expect(textsOf(card("a\nb a", "poster"))).toEqual(["a b a"]);
    expect(textsOf(tall)).toEqual(["ab", "ba"]);
    expect(tall.lines[1].y).toBeGreaterThan(bottomOf(tall.lines[0]));
  });

  test("evens out lines instead of leaving a word alone", () => {
    const lines = textsOf(card("aaaa aaaa aaaa aaaa a", "poster"));
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.at(-1)).not.toBe("a");
  });
});

describe("arcs", () => {
  test("joins every pair of letters, from the outermost in", () => {
    const model = card("never odd or even", "arcs");

    expect(textsOf(model)).toEqual(["never odd or even"]);
    expect(model.arcs).toHaveLength(7);
    const [line] = model.lines;
    const [outer] = model.arcs;
    const letter = model.fontSize * 0.6;
    expect(outer.x - outer.radiusX).toBeCloseTo(line.runs[0].x + letter / 2);
    expect(outer.x + outer.radiusX).toBeCloseTo(line.runs[0].x + line.width - letter / 2);
    for (const arc of model.arcs) {
      expect(arc.y).toBeGreaterThan(line.baseline);
      expect(arc.radiusX).toBeLessThanOrEqual(outer.radiusX);
    }
  });

  test("a lone center has no arc of its own", () => {
    expect(card("Ana", "arcs").arcs).toHaveLength(1);
  });

  test("are offered only for a text that fits on one line", () => {
    expect(arcsFit("never odd or even", "portrait", measure)).toBe(true);
    expect(arcsFit("never\nodd or even", "portrait", measure)).toBe(true);
    // wide enough for one shape only
    expect(arcsFit(EVA, "landscape", measure)).toBe(true);
    expect(arcsFit(`${EVA} ab`, "portrait", measure)).toBe(false);
    for (const format of FORMATS) {
      expect(arcsFit(DRAW, format, measure)).toBe(false);
      expect(arcsFit("ab\n\nba", format, measure)).toBe(false);
      expect(arcsFit("a", format, measure)).toBe(false);
      expect(arcsFit("", format, measure)).toBe(false);
    }
  });
});

describe("a QR code", () => {
  test("keeps clear of the text, the arcs and the wordmark", () => {
    for (const format of FORMATS) {
      for (const look of LOOKS) {
        for (const text of ["Ana", "never odd or even", EVA, ...(look === "arcs" ? [] : [DRAW])]) {
          const model = buildShareCard({ text, format, look, qr: qr(), measure });
          const code = model.qr!;
          expect(code.box).toBe(CARD_FORMATS[format].qrBox);
          expect(code.x + code.box).toBeLessThan(model.width);
          expect(code.y + code.box).toBeLessThan(model.height);
          expect(model.wordmark.align).toBe("left");
          for (const line of model.lines) {
            const right = line.runs[0].x + line.width;
            expect(right < code.x || bottomOf(line) < code.y).toBe(true);
          }
          for (const arc of model.arcs) {
            expect(arc.x + arc.radiusX < code.x || arc.y + arc.radiusY < code.y).toBe(true);
          }
        }
      }
    }
  });

  test("goes when a long text needs its room", () => {
    const model = buildShareCard({
      text: "abc cba ".repeat(240),
      format: "landscape",
      qr: qr(),
      measure,
    });

    expect(model.qr).toBeNull();
    expect(model.lines.length).toBeGreaterThan(0);
  });
});
