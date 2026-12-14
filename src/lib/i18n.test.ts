import { describe, expect, test, vi } from "vite-plus/test";

import {
  DEFAULT_UI_LANGUAGE,
  UI_LANGUAGES,
  UI_LANGUAGE_LABELS,
  UI_LANGUAGE_LOCALES,
  UI_LANGUAGE_TAGS,
  formatCount,
  getUiLanguage,
  initUiLanguage,
  interpolate,
  messages,
  resolveUiLanguage,
  resultCount,
  retryIn,
  setUiLanguage,
  subscribeUiLanguage,
  translate,
} from "@/lib/i18n";

describe("resolveUiLanguage", () => {
  test("the stored pref wins over detection", () => {
    expect(resolveUiLanguage("pt", ["en-US"])).toBe("pt");
    expect(resolveUiLanguage("de", ["pt-BR"])).toBe("de");
  });

  test("unknown stored values fall through to detection", () => {
    expect(resolveUiLanguage("xx", ["en-US"])).toBe("en");
    expect(resolveUiLanguage(42, ["pt-BR"])).toBe("pt");
  });

  test("matches the browser's tags on the primary subtag", () => {
    expect(resolveUiLanguage(undefined, ["pt-BR", "en"])).toBe("pt");
    expect(resolveUiLanguage(undefined, ["en-GB", "pt"])).toBe("en");
    expect(resolveUiLanguage(undefined, ["es", "pt-BR"])).toBe("es");
    expect(resolveUiLanguage(undefined, ["de-DE", "es"])).toBe("de");
    expect(resolveUiLanguage(undefined, ["fr-CA", "de"])).toBe("fr");
    expect(resolveUiLanguage(undefined, ["it-IT", "fr"])).toBe("it");
  });

  test("defaults to pt when detection finds no supported language", () => {
    expect(resolveUiLanguage(undefined, ["ja", "zh"])).toBe(DEFAULT_UI_LANGUAGE);
    expect(resolveUiLanguage(undefined, null)).toBe(DEFAULT_UI_LANGUAGE);
    expect(DEFAULT_UI_LANGUAGE).toBe("pt");
  });
});

describe("translate", () => {
  test("every language answers every key", () => {
    const enKeys = Object.keys(messages.en).sort();
    for (const lang of UI_LANGUAGES) {
      expect(lang in messages).toBe(true);
      expect(Object.keys(messages[lang]).sort()).toEqual(enKeys);
      expect(lang in UI_LANGUAGE_LABELS).toBe(true);
      expect(lang in UI_LANGUAGE_LOCALES).toBe(true);
      expect(lang in UI_LANGUAGE_TAGS).toBe(true);
    }
    expect([...UI_LANGUAGES]).toEqual(["pt", "en", "es", "de", "fr", "it"]);
  });

  test("the document-language tag is pt-BR for the pt UI code", () => {
    expect(UI_LANGUAGE_TAGS.pt).toBe("pt-BR");
    expect(UI_LANGUAGE_TAGS.en).toBe("en");
  });

  test("looks up the string in the requested language", () => {
    expect(translate("en", "status.palindrome")).toBe("Palindrome");
    expect(translate("pt", "status.palindrome")).toBe("Palíndromo");
    expect(translate("es", "status.palindrome")).toBe("Palíndromo");
    expect(translate("de", "status.palindrome")).toBe("Palindrom");
    expect(translate("fr", "status.palindrome")).toBe("Palindrome");
    expect(translate("it", "status.palindrome")).toBe("Palindromo");
  });

  test("formats a number in the UI language's locale", () => {
    expect(formatCount("en", 1234)).toBe("1,234");
    expect(formatCount("de", 1234)).toBe("1.234");
    expect(formatCount("pt", 42)).toBe("42");
  });

  test("pluralizes and formats the result count by language", () => {
    expect(resultCount("en", 1)).toBe("1 result");
    expect(resultCount("en", 1234)).toBe("1,234 results");
    expect(resultCount("pt", 1)).toBe("1 resultado");
    expect(resultCount("de", 1234)).toBe("1.234 Ergebnisse");
  });

  test("interpolate substitutes named placeholders and leaves unknown ones", () => {
    expect(interpolate("Pair {n} of {m}", { n: "2", m: "5" })).toBe("Pair 2 of 5");
    expect(interpolate("{count} results", { count: "1,234" })).toBe("1,234 results");
    expect(interpolate("Pair {n} of {m}", { n: "2" })).toBe("Pair 2 of {m}");
  });

  test("substitutes the retry countdown by language", () => {
    expect(retryIn("en", 42)).toBe("Try again in 42 seconds");
    expect(retryIn("pt", 42)).toBe("Tentar novamente em 42 segundos");
    expect(retryIn("es", 42)).toBe("Reintentar en 42 segundos");
    expect(retryIn("de", 42)).toBe("In 42 Sekunden erneut versuchen");
    expect(retryIn("fr", 42)).toBe("Réessayer dans 42 secondes");
    expect(retryIn("it", 42)).toBe("Riprova tra 42 secondi");
    expect(retryIn("en", 1)).toBe("Try again in 1 second");
    expect(retryIn("pt", 1)).toBe("Tentar novamente em 1 segundo");
    expect(retryIn("es", 1)).toBe("Reintentar en 1 segundo");
    expect(retryIn("de", 1)).toBe("In 1 Sekunde erneut versuchen");
    expect(retryIn("fr", 1)).toBe("Réessayer dans 1 seconde");
    expect(retryIn("it", 1)).toBe("Riprova tra 1 secondo");
  });
});

describe("the language store", () => {
  // these build on module state (initialized/current), so they must run
  // in file order: init first, then the switch tests. Vitest keeps that
  // order; a test that inits earlier would break the "runs once" case.
  test("init applies the stored pref, falling back to detection", () => {
    expect(initUiLanguage(undefined, ["ja"])).toBe(DEFAULT_UI_LANGUAGE);
  });

  test("init runs once: later calls never second-guess a switch", () => {
    // the store was initialized to the default above; a later stored pref
    // (from another App render) must not override a runtime switch
    setUiLanguage("en");
    expect(initUiLanguage("pt")).toBe("en");
  });

  test("setUiLanguage notifies subscribers, skipping no-op switches", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeUiLanguage(listener);

    setUiLanguage("pt");
    expect(getUiLanguage()).toBe("pt");
    expect(listener).toHaveBeenCalledTimes(1);

    setUiLanguage("pt");
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    setUiLanguage("en");
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
