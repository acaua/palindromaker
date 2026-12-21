import { useAppEnvironment } from "@/components/app-environment-context";
import { selectClass } from "@/components/ui";
import { useI18n } from "@/hooks/use-i18n";
import { setUiLanguage, UI_LANGUAGES, UI_LANGUAGE_LABELS } from "@/lib/i18n";
import type { UiLanguage } from "@/lib/i18n";

// the header menu's interface-language picker, styled like the finder's
// dictionary select but named as the interface language so the two cannot be
// confused; the choice is remembered like the mirror-editing toggle
export default function LanguageSwitcher() {
  const { prefs } = useAppEnvironment();
  const { lang, t } = useI18n();

  return (
    <label className="flex items-center justify-between gap-3">
      <span className="text-sm font-medium text-gray-600">{t("language.interface")}</span>
      <select
        aria-label={t("language.interface")}
        value={lang}
        onChange={(event) => {
          const next = event.target.value as UiLanguage;
          setUiLanguage(next);
          prefs.write({ uiLang: next });
        }}
        className={selectClass}
      >
        {UI_LANGUAGES.map((code) => (
          <option key={code} value={code}>
            {UI_LANGUAGE_LABELS[code]}
          </option>
        ))}
      </select>
    </label>
  );
}
