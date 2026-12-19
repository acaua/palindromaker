import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vite-plus/test";

import SkipLink from "@/components/skip-link";
import { setUiLanguage } from "@/lib/i18n";

afterEach(() => {
  cleanup();
  setUiLanguage("en");
  window.history.replaceState(null, "", "/");
});

describe("SkipLink", () => {
  test("focuses the page main content without changing the URL hash", () => {
    window.history.replaceState(null, "", "/p#t=Level");
    render(
      <>
        <SkipLink />
        <header>
          <button type="button">Write</button>
        </header>
        <main>
          <h1>Shared palindrome</h1>
        </main>
      </>,
    );

    const link = screen.getByRole("button", { name: "Skip to main content" });
    link.focus();
    expect(document.activeElement).toBe(link);

    fireEvent.click(link);

    expect(document.activeElement).toBe(screen.getByRole("main"));
    expect(window.location.hash).toBe("#t=Level");
  });

  test("the button is labelled in the current UI language", () => {
    setUiLanguage("pt");
    render(<SkipLink />);

    expect(screen.getByRole("button", { name: "Pular para o conteúdo principal" })).not.toBeNull();
  });
});
