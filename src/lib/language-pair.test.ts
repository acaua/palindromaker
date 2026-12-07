import { describe, expect, test } from "vite-plus/test";

import { dictionaryLanguageForUi } from "@/lib/language-pair";
import { UI_LANGUAGES } from "@/lib/i18n";

describe("dictionaryLanguageForUi", () => {
  test("maps every UI language except pt to itself", () => {
    for (const lang of UI_LANGUAGES) {
      expect(dictionaryLanguageForUi(lang)).toBe(lang === "pt" ? "pt-br" : lang);
    }
  });
});
