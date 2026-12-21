import { describe, expect, test } from "vite-plus/test";

import { CARD_FORMATS, CARD_LOOKS, buildShareCard, cardSpecFor } from "@/lib/share-card";
import type { CardFill, CardQrInput, ShareCardModel } from "@/lib/share-card";

// a deterministic stand-in for the canvas measureText: 0.6em per code point
const measure = (text: string, font: string): number => {
  const size = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 16);
  return Array.from(text).length * size * 0.6;
};

const matrix = (size: number): boolean[][] =>
  Array.from({ length: size }, () => Array.from({ length: size }, () => false));

const qr = (size = 25): CardQrInput => ({ matrix: matrix(size) });

const runs = (model: ShareCardModel) => model.lines.flatMap((line) => line.runs);

const textOf = (model: ShareCardModel, fill: CardFill | null): string =>
  runs(model)
    .filter((run) => run.fill === fill)
    .map((run) => run.text)
    .join("");

describe("buildShareCard", () => {
  test("uses the two social formats' exact pixel sizes", () => {
    const portrait = buildShareCard({ text: "A grama é amarga", format: "portrait", measure });
    const landscape = buildShareCard({ text: "A grama é amarga", format: "landscape", measure });

    expect([portrait.width, portrait.height]).toEqual([1080, 1350]);
    expect([landscape.width, landscape.height]).toEqual([1200, 630]);
    expect(portrait.format).toBe("portrait");
    expect(landscape.format).toBe("landscape");
  });

  test("soft-wraps single newlines and keeps blank lines as paragraph gaps", () => {
    const soft = buildShareCard({ text: "a\nb", format: "portrait", measure });
    expect(textOf(soft, null)).toBe("a b");
    expect(soft.lines).toHaveLength(1);

    const split = buildShareCard({ text: "ab\n\nba", format: "portrait", measure });
    expect(split.lines).toHaveLength(2);
    expect(split.lines[1].y - split.lines[0].y).toBeGreaterThan(split.lineHeight);
  });

  test("offers four looks and lays the editorial look out left-aligned", () => {
    for (const look of CARD_LOOKS) {
      const model = buildShareCard({ text: "A grama é amarga", format: "portrait", look, measure });
      expect(model.look).toBe(look);
      expect([model.width, model.height]).toEqual([1080, 1350]);
    }

    const editorial = buildShareCard({
      text: "A grama é amarga",
      format: "portrait",
      look: "editorial",
      measure,
    });
    const spec = cardSpecFor("portrait", "editorial");
    expect(spec.padX).toBe(96);
    expect(editorial.lines[0].runs[0].x).toBe(spec.padX);
    expect(editorial.fontSize).toBeLessThanOrEqual(spec.maxFont);
  });

  test("paints the center and the outermost pair", () => {
    const model = buildShareCard({ text: "A grama é amarga", format: "portrait", measure });

    expect(textOf(model, "center")).toBe("é");
    // the first and last letters are the outermost mirror step
    expect(textOf(model, "pivot")).toBe("A");
    expect(textOf(model, "mirror")).toBe("a");
  });

  test("the center wins when a one-letter palindrome is also its own pair", () => {
    const model = buildShareCard({ text: "a", format: "portrait", measure });

    expect(runs(model)).toHaveLength(1);
    expect(runs(model)[0].fill).toBe("center");
  });

  test("merges adjacent glyphs of the same role into one run", () => {
    const model = buildShareCard({ text: "aa", format: "portrait", measure });

    expect(runs(model)).toHaveLength(1);
    expect(runs(model)[0]).toMatchObject({ text: "aa", fill: "center" });
  });

  test("keeps the QR for short text and places it in the footer", () => {
    const model = buildShareCard({
      text: "A grama é amarga",
      format: "portrait",
      qr: qr(),
      measure,
    });

    expect(model.qr).not.toBeNull();
    expect(model.qr?.box).toBe(CARD_FORMATS.portrait.qrBox);
    expect(model.qr?.x).toBeGreaterThan(0);
    expect(model.qr?.y).toBeGreaterThan(0);
    expect((model.qr?.x ?? 0) + (model.qr?.box ?? 0)).toBeLessThanOrEqual(model.width);
    expect((model.qr?.y ?? 0) + (model.qr?.box ?? 0)).toBeLessThanOrEqual(model.height);
  });

  test("drops the QR rather than shrink a long palindrome below the floor", () => {
    const model = buildShareCard({
      text: "a".repeat(2000),
      format: "landscape",
      qr: qr(105),
      measure,
    });

    expect(model.qr).toBeNull();
    expect(model.fontSize).toBeGreaterThanOrEqual(CARD_FORMATS.landscape.minFont);
  });

  test("an empty text still produces a card shell", () => {
    const model = buildShareCard({ text: "  \n\n  ", format: "portrait", measure });

    expect(model.lines).toEqual([]);
    expect(model.fontSize).toBe(CARD_FORMATS.portrait.maxFont);
  });

  test("hard-breaks a word wider than the line", () => {
    const model = buildShareCard({ text: "a".repeat(120), format: "portrait", measure });
    const maxWidth = CARD_FORMATS.portrait.width - CARD_FORMATS.portrait.padX * 2;

    expect(model.lines.length).toBeGreaterThan(1);
    for (const line of model.lines) {
      expect(line.width).toBeLessThanOrEqual(maxWidth + 0.001);
    }
  });

  test("keeps every run inside the card", () => {
    const model = buildShareCard({
      text: "A man, a plan, a canal, Panama",
      format: "portrait",
      qr: qr(),
      measure,
    });

    for (const line of model.lines) {
      expect(line.y).toBeGreaterThanOrEqual(0);
      expect(line.baseline).toBeLessThanOrEqual(model.height);
      for (const run of line.runs) {
        expect(run.x).toBeGreaterThanOrEqual(0);
        expect(run.x + run.width).toBeLessThanOrEqual(model.width + 0.001);
      }
    }
  });
});
