import { UI_LANGUAGE_LOCALES } from "@/lib/i18n";
import type { UiLanguage } from "@/lib/i18n";

const UNITS: ReadonlyArray<[Intl.RelativeTimeFormatUnit, number]> = [
  ["year", 31_536_000],
  ["month", 2_592_000],
  ["week", 604_800],
  ["day", 86_400],
  ["hour", 3_600],
  ["minute", 60],
];

const formatters = new Map<UiLanguage, Intl.RelativeTimeFormat>();
const formatterFor = (lang: UiLanguage): Intl.RelativeTimeFormat => {
  let formatter = formatters.get(lang);
  if (!formatter) {
    formatter = new Intl.RelativeTimeFormat(UI_LANGUAGE_LOCALES[lang], { numeric: "auto" });
    formatters.set(lang, formatter);
  }
  return formatter;
};

// "10:42" in the UI language's locale; "" for an unparseable timestamp
const clockFormatters = new Map<UiLanguage, Intl.DateTimeFormat>();
export const formatClockTime = (iso: string, lang: UiLanguage): string => {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return "";
  let formatter = clockFormatters.get(lang);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(UI_LANGUAGE_LOCALES[lang], {
      hour: "2-digit",
      minute: "2-digit",
    });
    clockFormatters.set(lang, formatter);
  }
  return formatter.format(time);
};

// "2 days ago" / "há 2 dias"; "" when the timestamp is not a real date
export const formatRelativeTime = (iso: string, lang: UiLanguage, now = Date.now()): string => {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return "";
  const seconds = Math.round((time - now) / 1000);
  const formatter = formatterFor(lang);
  for (const [unit, span] of UNITS) {
    if (Math.abs(seconds) >= span) return formatter.format(Math.round(seconds / span), unit);
  }
  return formatter.format(seconds, "second");
};
