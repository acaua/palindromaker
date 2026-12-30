import { useId } from "react";
import { MagnifyingGlassIcon } from "@heroicons/react/24/solid";

import { segmentedItemClass, segmentedTrackClass, selectClass } from "@/components/ui";
import { useI18n } from "@/hooks/use-i18n";
import type { Language, SearchMode } from "@/lib/dictionary";
import { LANGUAGES } from "@/lib/dictionary";
import type { MessageKey } from "@/lib/i18n";

const modeKeys: Array<{ value: SearchMode; key: MessageKey }> = [
  { value: "starts", key: "finder.startsWith" },
  { value: "ends", key: "finder.endsWith" },
  { value: "contains", key: "finder.contains" },
];

// what to search for: the letters, the dictionary, and where to match
export default function WordFinderControls({
  query,
  onQueryChange,
  onQueryFocus,
  language,
  onLanguageChange,
  mode,
  onModeChange,
}: {
  query: string;
  onQueryChange: (query: string) => void;
  onQueryFocus?: () => void;
  language: Language;
  onLanguageChange: (language: Language) => void;
  mode: SearchMode;
  onModeChange: (mode: SearchMode) => void;
}) {
  const { t } = useI18n();
  const modeLabelId = useId();
  return (
    <div className="space-y-3 px-4 pb-4">
      <label className="relative block">
        <span className="sr-only">{t("finder.searchSr")}</span>
        <MagnifyingGlassIcon
          aria-hidden="true"
          className="pointer-events-none absolute top-3 left-3 h-5 w-5 text-muted"
        />
        <input
          type="text"
          aria-label={t("finder.searchAria")}
          placeholder={t("finder.searchPlaceholder")}
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          onFocus={onQueryFocus}
          className="min-h-11 w-full min-w-0 rounded-full border border-transparent bg-page py-2 pr-4 pl-10 text-base text-main outline-none placeholder:text-muted transition focus:border-second focus:ring-2 focus:ring-second"
        />
      </label>
      <label className="flex items-center gap-2 text-xs font-medium text-muted">
        {t("language.dictionary")}
        <select
          aria-label={t("finder.languageAria")}
          value={language}
          onChange={(event) => onLanguageChange(event.target.value as Language)}
          className={selectClass}
        >
          {LANGUAGES.map(({ code, label }) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <div>
        <span id={modeLabelId} className="mb-1.5 block text-xs font-medium text-muted">
          {t("finder.matchPosition")}
        </span>
        <div
          role="group"
          className={`grid grid-cols-3 ${segmentedTrackClass("sheet")}`}
          aria-labelledby={modeLabelId}
        >
          {modeKeys.map(({ value, key }) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              onClick={() => onModeChange(value)}
              className={segmentedItemClass(mode === value, "sm")}
            >
              {t(key)}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
