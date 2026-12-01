import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

import EditorPage from "@/components/editor-page";
import { readPrefs } from "@/lib/prefs";
import { DOC_STORAGE_KEY } from "@/lib/persistence";
import { renderWithQuery } from "@/test/query-client";

vi.mock("@/lib/dictionary", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/dictionary")>();
  return (await import("@/test/dictionary-mock")).withTestDictionary(actual);
});

afterEach(cleanup);

afterEach(() => {
  window.location.hash = "";
});

beforeEach(() => {
  localStorage.clear();
});

describe("EditorPage", () => {
  test("opens on the shared #t= fragment and consumes it", async () => {
    window.location.hash = "#t=A%20b%2C%20b%20a";

    renderWithQuery(<EditorPage />);

    const textbox = await screen.findByRole("textbox", { name: "Palindrome editor" });
    expect(textbox.textContent).toContain("A b, b a");
    // consumed, so a reload after "Edit this" falls back to storage
    await waitFor(() => expect(window.location.hash).toBe(""));
  });

  test("a stored document wins over the sample", async () => {
    localStorage.setItem(
      DOC_STORAGE_KEY,
      JSON.stringify({
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "roma é amor" }] }],
      }),
    );

    renderWithQuery(<EditorPage />);

    const textbox = await screen.findByRole("textbox", { name: "Palindrome editor" });
    expect(textbox.textContent).toContain("roma é amor");
  });

  test("closing the finder remembers it and returns focus to the trigger", async () => {
    renderWithQuery(<EditorPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Close word finder" }));

    expect(readPrefs(localStorage).finderOpen).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Find words" }));
  });

  test("Escape closes the finder and hands focus back to the trigger", async () => {
    renderWithQuery(<EditorPage />);
    await screen.findByRole("button", { name: "Find words" });

    fireEvent.keyDown(document, { key: "Escape" });

    expect(readPrefs(localStorage).finderOpen).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Find words" }));
  });

  test("the trigger's aria-controls matches the mounted panel, and is dropped while closed", async () => {
    renderWithQuery(<EditorPage />);
    const trigger = await screen.findByRole("button", { name: "Find words" });

    // open (the remembered default): the target exists
    expect(trigger.getAttribute("aria-controls")).toBe("word-finder-panel");
    expect(document.getElementById("word-finder-panel")).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Close word finder" }));

    // closed: the panel unmounts, so the attribute must not dangle
    expect(trigger.getAttribute("aria-controls")).toBeNull();
    expect(document.getElementById("word-finder-panel")).toBeNull();
  });
});
