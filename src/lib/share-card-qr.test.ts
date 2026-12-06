import { describe, expect, test } from "vite-plus/test";

import { CARD_QR_MIN_MODULE_PX, buildCardQr } from "@/lib/share-card-qr";

describe("buildCardQr", () => {
  test("encodes a normal share link with a scannable module size", () => {
    const qr = buildCardQr("https://palindromaker.test/p#t=A%20grama%20%C3%A9%20amarga", 240);

    expect(qr).not.toBeNull();
    const matrix = qr!.matrix;
    expect(matrix.length).toBeGreaterThan(0);
    for (const row of matrix) expect(row).toHaveLength(matrix.length);
    expect(240 / matrix.length).toBeGreaterThanOrEqual(CARD_QR_MIN_MODULE_PX);
  });

  test("drops a link that is too dense for the box", () => {
    const url = `https://palindromaker.test/p#t=${"x".repeat(450)}`;

    expect(buildCardQr(url, 240)).toBeNull();
  });

  test("drops a link past the version cap", () => {
    const url = `https://palindromaker.test/p#t=${"x".repeat(2000)}`;

    expect(buildCardQr(url, 240)).toBeNull();
  });

  test("rejects missing input", () => {
    expect(buildCardQr("", 240)).toBeNull();
    expect(buildCardQr("https://palindromaker.test", 0)).toBeNull();
  });
});
