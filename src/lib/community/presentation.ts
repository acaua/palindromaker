import type { CommunityChallenge, CommunityStatus } from "@/lib/community/types";
import { UI_LANGUAGE_LOCALES } from "@/lib/i18n";
import type { UiLanguage } from "@/lib/i18n";

const TIME_ZONE = "America/Sao_Paulo";

// The numbered tag belongs to an open challenge; once it closes the archive
// keeps the entry as practice and drops that tag from what it displays.
export const displayTags = (
  challenge: CommunityChallenge,
  status: CommunityStatus,
): readonly string[] => {
  if (status !== "closed") return challenge.tags;
  const numbered = `#desafiopalindromo${challenge.number}`;
  return challenge.tags.filter((tag) => tag !== numbered);
};

// Dates are shown in São Paulo time: the archive's day boundaries use that
// timezone regardless of where the reader is.
export const formatCommunityDay = (day: string, lang: UiLanguage): string => {
  const parsed = new Date(`${day}T12:00:00-03:00`);
  if (Number.isNaN(parsed.getTime())) return "";
  return new Intl.DateTimeFormat(UI_LANGUAGE_LOCALES[lang], {
    timeZone: TIME_ZONE,
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(parsed);
};

export const formatCommunityInstant = (instant: string, lang: UiLanguage): string => {
  const parsed = new Date(instant);
  if (Number.isNaN(parsed.getTime())) return "";
  return new Intl.DateTimeFormat(UI_LANGUAGE_LOCALES[lang], {
    timeZone: TIME_ZONE,
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(parsed);
};
