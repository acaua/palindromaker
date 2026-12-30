import { describe, expect, test } from "vite-plus/test";

import { linesOf, mirrorArc } from "@/lib/mirror-arc";
import type { Box, Point } from "@/lib/mirror-arc";

// a run on the given line of a text set in lines 50 apart, letters 30 tall
const run = (line: number, left: number, right: number): Box => ({
  left,
  right,
  top: 10 + line * 50,
  bottom: 40 + line * 50,
});

const arc = (
  first: Box[],
  second: Box[],
  { lines = 1, floor = 1000, center }: { lines?: number; floor?: number; center?: Point } = {},
) => mirrorArc({ first, second, center, lineHeight: 50, width: 400, textEnd: lines * 50, floor });

// the lowest control point of the curve
const depthOf = (shape: ReturnType<typeof arc>) =>
  Math.max(...[...(shape?.curve ?? "").matchAll(/C\S+ (\S+)/g)].map((match) => Number(match[1])));

// how far across the bow reaches, halfway along
const bowOf = (shape: ReturnType<typeof arc>) => {
  const [x1, , x2, , x3, , x4] = (shape?.curve.match(/[\d.]+/g) ?? []).map(Number);
  return (x1! + 3 * x2! + 3 * x3! + x4!) / 8;
};

describe("linesOf", () => {
  test("joins the pieces of one line and drops empty ones", () => {
    expect(linesOf([run(0, 10, 20), run(0, 20, 20), run(0, 20, 35), run(1, 5, 9)])).toEqual([
      run(0, 10, 35),
      run(1, 5, 9),
    ]);
  });
});

describe("mirrorArc", () => {
  test("underlines both runs and curves below the line they share", () => {
    expect(arc([run(0, 20, 60)], [run(0, 100, 140)])).toMatchObject({
      first: "M21 43H59",
      second: "M101 43H139",
      curve: "M40 43C40 81 120 81 120 43",
      crosses: false,
    });
  });

  test("stays above a line that follows, even when the run wraps onto it", () => {
    const shape = arc([run(0, 20, 60)], [run(0, 200, 300), run(1, 20, 50)], { lines: 2 });
    // three quarters of the control points' depth, over letters that start at 60
    expect(43 + (depthOf(shape) - 43) * 0.75).toBeLessThan(60);
    // the wrapped part is underlined on both lines
    expect(shape?.second).toBe("M201 43H299M21 93H49");
  });

  test("stays above whatever stands at the bottom of the sheet", () => {
    const open = depthOf(arc([run(0, 20, 60)], [run(0, 340, 380)]));
    const low = depthOf(arc([run(0, 20, 60)], [run(0, 340, 380)], { floor: 70 }));
    expect(43 + (open - 43) * 0.75).toBeGreaterThan(70);
    expect(43 + (low - 43) * 0.75).toBeLessThanOrEqual(70);
  });

  test("goes through the space to the next line", () => {
    expect(arc([run(0, 20, 60)], [run(1, 100, 140)], { lines: 2 })).toMatchObject({
      curve: "M40 43C40 58.3 120 49.8 120 63",
      crosses: false,
    });
  });

  test("bows behind the lines between two distant ones", () => {
    const shape = arc([run(0, 100, 160)], [run(3, 140, 180)], { lines: 4 });
    expect(shape).toMatchObject({ first: "M101 43H159", second: "M141 193H179", crosses: true });
    expect(shape?.curve).toMatch(/^M130 43C.* 160 161$/);
    expect(bowOf(shape)).toBeGreaterThan(160);
  });

  test("bows to the left when both words are on the right, and never leaves the sheet", () => {
    const left = arc([run(0, 340, 390)], [run(9, 330, 380)], { lines: 10 });
    expect(bowOf(left)).toBeLessThan(355);
    expect(bowOf(left)).toBeGreaterThanOrEqual(20);
    const right = arc([run(0, 20, 390)], [run(30, 20, 390)], { lines: 31 });
    expect(bowOf(right)).toBeLessThanOrEqual(380);
  });

  test("changes color where the text turns", () => {
    const along = arc([run(0, 20, 60)], [run(0, 100, 140)], { center: { x: 60, y: 25 } });
    expect(along?.turn).toEqual({ from: { x: 40, y: 43 }, to: { x: 120, y: 43 }, at: 0.25 });
    const down = arc([run(0, 20, 60)], [run(4, 20, 60)], { lines: 5, center: { x: 0, y: 127 } });
    expect(down?.turn.at).toBe(0.5);
    // both colors always show
    const early = arc([run(0, 20, 60)], [run(1, 20, 60)], { lines: 2, center: { x: 0, y: 25 } });
    expect(early?.turn.at).toBe(0.15);
  });

  test("draws nothing without letters to join", () => {
    expect(arc([], [run(0, 1, 9)])).toBeNull();
  });
});
