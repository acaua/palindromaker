import { describe, expect, test } from "vite-plus/test";

import { mostlyReplaced, shouldCaptureVersion } from "@/lib/version-policy";
import { MAX_DOCUMENT_TEXT } from "@/lib/versions";

describe("shouldCaptureVersion", () => {
  test("any text with at least three letters, within the storage cap", () => {
    expect(shouldCaptureVersion("abc")).toBe(true);
    expect(shouldCaptureVersion("spoon")).toBe(true);
    expect(shouldCaptureVersion("a".repeat(MAX_DOCUMENT_TEXT))).toBe(true);
  });

  test("empty, shorter and oversized texts are skipped", () => {
    expect(shouldCaptureVersion("   ")).toBe(false);
    expect(shouldCaptureVersion("ab")).toBe(false);
    expect(shouldCaptureVersion("a".repeat(MAX_DOCUMENT_TEXT + 1))).toBe(false);
  });
});

describe("mostlyReplaced", () => {
  test("clearing replaces the draft", () => {
    expect(mostlyReplaced("A man, a plan, a canal: Panama", "")).toBe(true);
    expect(mostlyReplaced("spoon", "")).toBe(true);
  });

  test("a wholesale rewrite replaces the draft", () => {
    expect(mostlyReplaced("A man, a plan, a canal: Panama", "completely new text")).toBe(true);
  });

  test("an edit keeps the draft", () => {
    expect(
      mostlyReplaced("A man, a plan, a canal: Panama", "A man, a plan, a canal: Panama!"),
    ).toBe(false);
    expect(mostlyReplaced("desserts", "stressed")).toBe(false);
  });

  test("a previous text shorter than the boundary floor never counts", () => {
    expect(mostlyReplaced("abcd", "")).toBe(false);
    expect(mostlyReplaced("gui", "")).toBe(false);
  });
});
