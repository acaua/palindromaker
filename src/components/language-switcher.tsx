import { GlobeAltIcon } from "@heroicons/react/24/outline";

import { useAppEnvironment } from "@/components/app-environment-context";
import { selectClass } from "@/components/ui";
import { useI18n } from "@/hooks/use-i18n";
import { setUiLanguage, UI_LANGUAGES, UI_LANGUAGE_LABELS } from "@/lib/i18n";
import type { UiLanguage } from "@/lib/i18n";

// the header's interface-language picker, styled like the finder's dictionary
// select but named as the interface language so the two cannot be confused;
// the choice is remembered like the mirror-editing toggle
export default function LanguageSwitcher({ showLabel = false }: { showLabel?: boolean }) {
  const { prefs } = useAppEnvironment();
  const { lang, t } = useI18n();
  const label = t("language.interface");

  return (
    <label className="flex items-center gap-1.5">
      {showLabel ? (
        <span className="text-xs font-medium text-gray-500">{label}</span>
      ) : (
        <GlobeAltIcon aria-hidden="true" className="h-4 w-4 shrink-0 text-gray-400" />
      )}
      <select
        aria-label={label}
        value={lang}
        title={`${label}: ${UI_LANGUAGE_LABELS[lang]}`}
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
