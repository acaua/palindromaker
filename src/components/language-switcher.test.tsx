import { fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vite-plus/test";

import LanguageSwitcher from "@/components/language-switcher";
import { getUiLanguage, setUiLanguage, UI_LANGUAGES, UI_LANGUAGE_LABELS } from "@/lib/i18n";
import { readPrefs } from "@/lib/prefs";
import { renderWithQuery } from "@/test/query-client";

describe("LanguageSwitcher", () => {
  afterEach(() => {
    setUiLanguage("en");
    localStorage.clear();
  });

  test("lists every UI language, native names, current one selected", () => {
    renderWithQuery(<LanguageSwitcher />);

    const select = screen.getByRole("combobox", {
      name: "Interface language",
    }) as HTMLSelectElement;
    expect([...select.options].map((option) => option.value)).toEqual([...UI_LANGUAGES]);
    expect([...select.options].map((option) => option.textContent)).toEqual(
      UI_LANGUAGES.map((code) => UI_LANGUAGE_LABELS[code]),
    );
    expect(select.value).toBe(getUiLanguage());
  });

  test("can show its visible interface-language label", () => {
    renderWithQuery(<LanguageSwitcher showLabel />);

    expect(screen.getByText("Interface language")).not.toBeNull();
    expect(screen.getByRole("combobox", { name: "Interface language" })).not.toBeNull();
  });

  test("choosing a language switches the UI and is remembered", () => {
    renderWithQuery(<LanguageSwitcher />);
    // hold the element: switching the language changes its accessible
    // name ("Interface language" becomes "Idioma da interface"), so
    // re-querying would miss it
    const select = screen.getByRole("combobox", {
      name: "Interface language",
    }) as HTMLSelectElement;

    fireEvent.change(select, { target: { value: "pt" } });

    expect(getUiLanguage()).toBe("pt");
    expect(select.value).toBe("pt");
    expect(readPrefs(localStorage).uiLang).toBe("pt");
  });
});
