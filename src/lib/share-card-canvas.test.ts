import { readFileSync } from "node:fs";

import { afterEach, describe, expect, test, vi } from "vite-plus/test";

import { buildShareCard } from "@/lib/share-card";
import type { CardLook } from "@/lib/share-card";
import {
  CARD_PALETTES,
  CARD_PALETTE_NAMES,
  CARD_WHITE,
  cardFontReady,
  loadCardFont,
  paintShareCard,
} from "@/lib/share-card-canvas";
import type { CardContext, CardPalette } from "@/lib/share-card-canvas";

const VIOLET = CARD_PALETTES.violet;

const measure = (text: string, font: string): number => {
  const size = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 16);
  return Array.from(text).length * size * 0.6;
};

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  fill: string;
}

const recorder = () => {
  const rects: Rect[] = [];
  const blocks: Rect[] = [];
  const texts: Array<{ text: string; fill: string; font: string }> = [];
  const arcs: string[] = [];
  const color = (style: CardContext["fillStyle"]) => (typeof style === "string" ? style : "");
  let shape: Omit<Rect, "fill"> | undefined;
  const ctx: CardContext = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    fillRect: (x, y, w, h) => rects.push({ x, y, w, h, fill: color(ctx.fillStyle) }),
    fillText: (text) => texts.push({ text, fill: color(ctx.fillStyle), font: ctx.font }),
    beginPath: () => (shape = undefined),
    roundRect: (x, y, w, h) => (shape = { x, y, w, h }),
    ellipse: () => undefined,
    fill: () => shape && blocks.push({ ...shape, fill: color(ctx.fillStyle) }),
    stroke: () => arcs.push(color(ctx.strokeStyle)),
  };
  return { ctx, rects, blocks, texts, arcs };
};

const paint = (
  text: string,
  look: CardLook,
  matrix?: boolean[][],
  palette: CardPalette = "violet",
) => {
  const model = buildShareCard({
    text,
    look,
    format: "portrait",
    qr: matrix ? { matrix } : null,
    measure,
  });
  const record = recorder();
  paintShareCard(record.ctx, model, palette);
  const fillOf = (part: string) => record.texts.find((item) => item.text.includes(part))?.fill;
  return { ...record, model, fillOf };
};

afterEach(() => vi.unstubAllGlobals());

describe("paintShareCard", () => {
  test("the default colors are the page's own", () => {
    const css = readFileSync("src/styles/globals.css", "utf8");
    for (const [name, value] of Object.entries(VIOLET)) {
      expect(css).toContain(`--color-${name}: ${value};`);
    }
  });

  test("every pair of colors is easy to read in every look", () => {
    const luminance = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((at) => {
        const channel = parseInt(hex.slice(at, at + 2), 16) / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    // both inks are darker than what they are read against
    const contrast = (light: string, dark: string) =>
      (luminance(light) + 0.05) / (luminance(dark) + 0.05);

    for (const name of CARD_PALETTE_NAMES) {
      const { first, second, page } = CARD_PALETTES[name];
      // the first ink also draws the QR code, which a camera has to read
      expect(contrast(CARD_WHITE, first), name).toBeGreaterThan(7);
      expect(contrast(CARD_WHITE, second), name).toBeGreaterThan(4.5);
      expect(contrast(page, first), name).toBeGreaterThan(4.5);
      expect(contrast(page, second), name).toBeGreaterThan(4.5);
      // told apart by brightness too, not by hue alone
      expect(contrast(second, first), name).toBeGreaterThan(1.3);
    }
  });

  test("another pair replaces both colors everywhere", () => {
    const { first, second, page } = CARD_PALETTES.blue;
    const matrix = [[true]];
    for (const look of ["fold", "poster", "arcs"] as const) {
      const { rects, blocks, texts, arcs } = paint("never odd or even", look, matrix, "blue");
      const used = [...rects, ...blocks, ...texts].map((item) => item.fill).concat(arcs);
      expect(new Set(used)).toEqual(
        new Set([CARD_WHITE, first, second, ...(look === "arcs" ? [page] : [])]),
      );
    }
  });

  test("the fold is violet above, green below, with white letters", () => {
    const { rects, blocks, texts, fillOf, model } = paint("never odd or even", "fold");

    expect(rects).toEqual([
      { x: 0, y: 0, w: 1080, h: 1350, fill: VIOLET.first },
      { x: 0, y: 675, w: 1080, h: 675, fill: VIOLET.second },
    ]);
    expect(fillOf("never")).toBe(CARD_WHITE);
    expect(fillOf("even")).toBe(CARD_WHITE);
    // both letters are over both colors, so they share an ink
    expect(blocks.map((block) => block.fill)).toEqual([CARD_WHITE, CARD_WHITE]);
    expect(texts.filter((item) => item.text === "d").map((item) => item.fill)).toEqual([
      VIOLET.first,
      VIOLET.first,
    ]);
    expect(texts.at(-1)).toMatchObject({ text: "Palindromaker", fill: CARD_WHITE });
    expect(model.wordmark.align).toBe("right");
  });

  test("a pair on either side of the fold takes each side's ink", () => {
    const { texts } = paint("step on no pets", "fold");

    expect(texts.filter((item) => item.text === "n").map((item) => item.fill)).toEqual([
      VIOLET.first,
      VIOLET.second,
    ]);
  });

  test("the poster writes both inks on white, the center in white on blocks", () => {
    const { rects, blocks, texts, fillOf, arcs } = paint("never odd or even", "poster");

    expect(rects).toEqual([{ x: 0, y: 0, w: 1080, h: 1350, fill: CARD_WHITE }]);
    expect(fillOf("never")).toBe(VIOLET.first);
    expect(fillOf("even")).toBe(VIOLET.second);
    expect(blocks.map((block) => block.fill)).toEqual([VIOLET.first, VIOLET.second]);
    expect(texts.filter((item) => item.text === "d").map((item) => item.fill)).toEqual([
      CARD_WHITE,
      CARD_WHITE,
    ]);
    expect(arcs).toEqual([]);
  });

  test("Arcs draws one green arc for each pair", () => {
    const { rects, arcs } = paint("never odd or even", "arcs");

    expect(rects[0].fill).toBe(VIOLET.page);
    expect(arcs).toEqual(Array.from({ length: 7 }, () => VIOLET.second));
  });

  test("draws the QR code on a white square", () => {
    const { rects, model } = paint("Ana", "poster", [
      [true, false],
      [false, true],
    ]);

    const { x, y, box } = model.qr!;
    expect(rects).toContainEqual({ x, y, w: box, h: box, fill: CARD_WHITE });
    const modules = rects.filter((rect) => rect.fill === VIOLET.first);
    expect(modules.map((rect) => [rect.x, rect.y])).toEqual([
      [x, y],
      [x + box / 2, y + box / 2],
    ]);
  });
});

describe("the card's font", () => {
  test("is asked for with the letters it has to draw", async () => {
    const check = vi.fn(() => false);
    const load = vi.fn(() => Promise.resolve([]));
    vi.stubGlobal("document", { fonts: { check, load } });

    expect(cardFontReady("Σάς")).toBe(false);
    await loadCardFont("Σάς");

    expect(load).toHaveBeenCalledWith(
      expect.stringContaining("Bricolage Grotesque Variable"),
      expect.stringContaining("Σάς"),
    );
  });

  test("failing to load, or never answering, does not hold the card back", async () => {
    vi.stubGlobal("document", { fonts: { load: () => Promise.reject(new Error("offline")) } });
    await expect(loadCardFont("a")).resolves.toBeUndefined();

    vi.useFakeTimers();
    vi.stubGlobal("document", { fonts: { load: () => new Promise(() => undefined) } });
    const waiting = loadCardFont("a");
    await vi.runAllTimersAsync();
    await expect(waiting).resolves.toBeUndefined();
    vi.useRealTimers();
  });

  test("counts as ready where the browser cannot tell", () => {
    expect(cardFontReady("a")).toBe(true);
  });
});
