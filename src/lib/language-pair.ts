import type { Language } from "@/lib/dictionary";
import type { UiLanguage } from "@/lib/i18n";

// The UI languages and the dictionary languages are the same six, except
// that the pt UI code is Brazilian Portuguese. Until the user makes an
// explicit dictionary choice, the daily prompt and the finder start from the
// language the interface is already in.
const BY_UI_LANGUAGE: Record<UiLanguage, Language> = {
  pt: "pt-br",
  en: "en",
  es: "es",
  de: "de",
  fr: "fr",
  it: "it",
};

export const dictionaryLanguageForUi = (lang: UiLanguage): Language => BY_UI_LANGUAGE[lang];
