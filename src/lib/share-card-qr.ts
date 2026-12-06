import { encode } from "uqr";

import type { CardQrInput } from "@/lib/share-card";

// A card-sized QR. The share link is the payload, so a code that cannot be
// scanned comfortably is worse than no code at all: the version is capped and
// the caller's box must leave at least ~3px per module on the printed image.
// ECC M is a compromise: enough redundancy for a photographed screen, still
// room for a normal share URL.
export const CARD_QR_MAX_VERSION = 20;
export const CARD_QR_MIN_MODULE_PX = 3;
export const CARD_QR_ECC = "M" as const;

export const buildCardQr = (url: string, box: number): CardQrInput | null => {
  if (url === "" || box <= 0) return null;
  try {
    const qr = encode(url, {
      ecc: CARD_QR_ECC,
      maxVersion: CARD_QR_MAX_VERSION,
      border: 4,
    });
    // qr.size includes the quiet-zone border
    if (box / qr.size < CARD_QR_MIN_MODULE_PX) return null;
    return { matrix: qr.data };
  } catch {
    // too long for the version cap (or a string the encoder rejects): the
    // card goes out without a QR, never with an unscannable one
    return null;
  }
};
