import { describe, expect, test } from "vite-plus/test";

import { buildShareCard } from "@/lib/share-card";
import {
  CARD_LOOK_PALETTES,
  CARD_PAPER,
  CARD_QR_INK,
  CARD_QR_PAPER,
  paintShareCard,
} from "@/lib/share-card-canvas";
import type { CardColors, CardContext } from "@/lib/share-card-canvas";

const measure = (text: string, font: string): number => {
  const size = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 16);
  return Array.from(text).length * size * 0.6;
};

const COLORS: CardColors = { center: "#c", pivot: "#p", mirror: "#m" };

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  fill: string;
}

interface DrawnText {
  text: string;
  x: number;
  y: number;
  fill: string;
  font: string;
}

const recorder = () => {
  const rects: Rect[] = [];
  const texts: DrawnText[] = [];
  const fill = (): string => (typeof ctx.fillStyle === "string" ? ctx.fillStyle : "");
  const ctx: CardContext = {
    fillStyle: "#000000",
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    fillRect(x, y, w, h) {
      rects.push({ x, y, w, h, fill: fill() });
    },
    fillText(text, x, y) {
      texts.push({ text, x, y, fill: fill(), font: ctx.font });
    },
  };
  return { ctx, rects, texts };
};

describe("paintShareCard", () => {
  test("fills the paper, the highlights, the text and the wordmark", () => {
    const model = buildShareCard({ text: "A grama é amarga", format: "portrait", measure });
    const { ctx, rects, texts } = recorder();

    paintShareCard(ctx, model, COLORS);

    expect(rects[0]).toEqual({ x: 0, y: 0, w: model.width, h: model.height, fill: CARD_PAPER });
    const fills = new Set(rects.map((rect) => rect.fill));
    expect(fills).toContain(COLORS.center);
    expect(fills).toContain(COLORS.pivot);
    expect(fills).toContain(COLORS.mirror);

    const allText = texts.map((item) => item.text).join("");
    expect(allText).toContain("grama");
    expect(allText).toContain("Palindromaker");
    // the wordmark uses the sans stack, not the monospace card font
    expect(texts.at(-1)?.font).toContain("ui-sans-serif");
  });

  test("paints the violet look with marker strokes and white text", () => {
    const model = buildShareCard({
      text: "A grama é amarga",
      format: "portrait",
      look: "violet",
      measure,
    });
    const { ctx, rects, texts } = recorder();

    paintShareCard(ctx, model, COLORS);

    const palette = CARD_LOOK_PALETTES.violet;
    expect(rects[0]).toEqual({
      x: 0,
      y: 0,
      w: model.width,
      h: model.height,
      fill: palette.background,
    });
    const highlights = rects.filter((rect) => Object.values(palette.fills).includes(rect.fill));
    expect(highlights.length).toBeGreaterThan(0);
    for (const rect of highlights) expect(rect.h).toBeLessThan(model.fontSize);
    expect(texts.find((item) => item.text.includes("grama"))?.fill).toBe(palette.ink);
  });

  test("paints the ink look with outlined highlights on a dark background", () => {
    const model = buildShareCard({
      text: "A grama é amarga",
      format: "portrait",
      look: "ink",
      measure,
    });
    const { ctx, rects, texts } = recorder();

    paintShareCard(ctx, model, COLORS);

    const palette = CARD_LOOK_PALETTES.ink;
    expect(rects[0]?.fill).toBe(palette.background);
    const highlights = rects.filter((rect) => Object.values(palette.fills).includes(rect.fill));
    // each outlined span is four bars, each thinner than the glyph box
    expect(highlights.length).toBeGreaterThanOrEqual(4);
    for (const rect of highlights) expect(rect.h).toBeLessThan(model.fontSize);
    expect(texts.find((item) => item.text.includes("grama"))?.fill).toBe(palette.ink);
  });

  test("draws the QR plate and its dark modules", () => {
    const model = buildShareCard({
      text: "A grama é amarga",
      format: "portrait",
      qr: {
        matrix: [
          [true, false],
          [false, true],
        ],
      },
      measure,
    });
    const { ctx, rects } = recorder();

    paintShareCard(ctx, model, COLORS);

    const qr = model.qr!;
    expect(rects).toContainEqual({
      x: qr.x,
      y: qr.y,
      w: qr.box,
      h: qr.box,
      fill: CARD_QR_PAPER,
    });
    const ink = rects.filter((rect) => rect.fill === CARD_QR_INK);
    expect(ink).toHaveLength(2);
    expect(ink[0].x).toBeGreaterThanOrEqual(qr.x);
    expect(ink[0].y).toBeGreaterThanOrEqual(qr.y);
  });

  test("a card without a QR paints no QR ink", () => {
    const model = buildShareCard({ text: "A grama é amarga", format: "portrait", measure });
    const { ctx, rects } = recorder();

    paintShareCard(ctx, model, COLORS);

    expect(rects.some((rect) => rect.fill === CARD_QR_INK)).toBe(false);
    expect(rects.some((rect) => rect.fill === CARD_QR_PAPER)).toBe(false);
  });
});
