import { describe, expect, test } from "vite-plus/test";

import { clipboardOrNull, copyImage, copyText, imageClipboardOrNull } from "@/lib/clipboard";

describe("clipboardOrNull", () => {
  test("is null without a browser global", () => {
    // node project: no navigator at all
    expect(clipboardOrNull()).toBeNull();
  });
});

describe("copyText", () => {
  test("writes through to the writer", async () => {
    const written: string[] = [];
    const writer = {
      writeText: async (text: string) => {
        written.push(text);
      },
    };
    await expect(copyText(writer, "Anita lava la tina")).resolves.toBe(true);
    expect(written).toEqual(["Anita lava la tina"]);
  });

  test("survives a rejection", async () => {
    const writer = {
      writeText: async () => {
        throw new Error("permission denied");
      },
    };
    await expect(copyText(writer, "hello")).resolves.toBe(false);
  });

  test("is false without a writer", async () => {
    await expect(copyText(null, "hello")).resolves.toBe(false);
  });
});

describe("imageClipboardOrNull", () => {
  test("is null without a browser global", () => {
    expect(imageClipboardOrNull()).toBeNull();
  });
});

describe("copyImage", () => {
  class FakeItem {
    constructor(public readonly items: Record<string, Blob>) {}
  }

  test("writes the PNG through the injected ClipboardItem", async () => {
    const written: ClipboardItem[][] = [];
    const writer = {
      write: async (items: ClipboardItem[]) => {
        written.push(items);
      },
    };
    const blob = new Blob(["png"], { type: "image/png" });

    await expect(
      copyImage(writer, blob, FakeItem as unknown as typeof ClipboardItem),
    ).resolves.toBe(true);
    expect(written).toHaveLength(1);
    expect(written[0][0]).toBeInstanceOf(FakeItem);
  });

  test("survives a rejection", async () => {
    const writer = {
      write: async () => {
        throw new Error("permission denied");
      },
    };

    await expect(
      copyImage(
        writer,
        new Blob(["png"], { type: "image/png" }),
        FakeItem as unknown as typeof ClipboardItem,
      ),
    ).resolves.toBe(false);
  });

  test("is false without a writer or a constructor", async () => {
    const blob = new Blob(["png"], { type: "image/png" });

    await expect(copyImage(null, blob, FakeItem as unknown as typeof ClipboardItem)).resolves.toBe(
      false,
    );
    // node has no ClipboardItem global and the caller passed none
    await expect(copyImage({ write: async () => {} }, blob)).resolves.toBe(false);
  });
});
