import { useState } from "react";
import type { ReactNode } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";

import { useAppEnvironment } from "@/components/app-environment-context";
import PageHeading from "@/components/page-heading";
import ReaderMain from "@/components/reader-main";
import { useI18n } from "@/hooks/use-i18n";
import { challengeById, challengeForDay, isTodayChallenge } from "@/lib/challenge";
import type { Challenge } from "@/lib/challenge";
import { readChallengeProgress } from "@/lib/challenge-progress";
import type { ChallengeProgress } from "@/lib/challenge-progress";
import { LANGUAGES } from "@/lib/dictionary";
import type { Language } from "@/lib/dictionary";
import { formatCount, interpolate, UI_LANGUAGE_LOCALES } from "@/lib/i18n";
import { dictionaryLanguageForUi } from "@/lib/language-pair";
import { dayKey } from "@/lib/local-day";
import { createLocalDocument } from "@/lib/open-document";

const languageLabel = (language: Language): string =>
  LANGUAGES.find((entry) => entry.code === language)?.label ?? language;

// The page is split from the view so the date, the pool and the progress can
// be driven directly in tests without a router or the wall clock.
export function DailyChallengeView({
  challenge,
  language,
  isToday,
  missing,
  dateLabel,
  progress,
  starting,
  failed,
  showLanguagePicker,
  completedThisPrompt,
  streakComplete,
  onStart,
  onLanguageChange,
  backToToday,
}: {
  challenge: Challenge;
  language: Language;
  isToday: boolean;
  missing: boolean;
  dateLabel: string;
  progress: ChallengeProgress;
  starting: boolean;
  failed: boolean;
  showLanguagePicker: boolean;
  completedThisPrompt: boolean;
  streakComplete: boolean;
  onStart: () => void;
  onLanguageChange: (language: Language) => void;
  backToToday?: ReactNode;
}) {
  const { t, lang } = useI18n();
  const practice = !isToday || streakComplete;
  const label = practice ? t("challenge.practice") : t("challenge.today");
  const startLabel = starting
    ? t("challenge.starting")
    : completedThisPrompt
      ? t("challenge.startAgain")
      : t("challenge.start");

  return (
    <ReaderMain>
      <div className="mx-auto w-full max-w-3xl">
        <PageHeading>{t("challenge.title")}</PageHeading>
        {isToday && <p className="mt-2 text-sm text-gray-600 md:text-base">{dateLabel}</p>}

        {missing && (
          <p
            role="alert"
            className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
          >
            {t("challenge.missing")}
          </p>
        )}

        <section
          aria-labelledby="daily-challenge-prompt"
          className="mt-5 rounded-xl bg-white p-5 shadow-[0_1px_3px_rgba(0,0,0,0.06)] md:mt-6 md:p-6"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <p className="text-xs font-semibold tracking-wide text-violet-800 uppercase">{label}</p>
            {!isToday && (
              <p className="text-xs text-gray-500">
                {t("challenge.language")}: {languageLabel(language)}
              </p>
            )}
          </div>

          <h2
            id="daily-challenge-prompt"
            className="mt-2 text-lg font-semibold break-words text-gray-900 md:text-xl"
          >
            {challenge.title}
          </h2>

          {isToday && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-medium">
              <span className="rounded-full bg-violet-50 px-2.5 py-1 text-violet-800">
                {interpolate(t("challenge.streak"), {
                  count: formatCount(lang, progress.current),
                })}
              </span>
              {progress.longest > 0 && progress.longest !== progress.current && (
                <span className="rounded-full bg-gray-50 px-2.5 py-1 text-gray-600">
                  {interpolate(t("challenge.longest"), {
                    count: formatCount(lang, progress.longest),
                  })}
                </span>
              )}
              {completedThisPrompt && (
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-800">
                  {t("challenge.completedToday")}
                </span>
              )}
              {streakComplete && (
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-800">
                  {t("challenge.streakComplete")}
                </span>
              )}
            </div>
          )}

          {practice && (
            <p className="mt-3 text-sm text-gray-600">
              {isToday ? t("challenge.streakCompleteNote") : t("challenge.practiceNote")}
            </p>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onStart}
              disabled={starting}
              className="inline-flex cursor-pointer items-center rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-violet-700 disabled:cursor-not-allowed disabled:bg-violet-300 max-md:min-h-11"
            >
              {startLabel}
            </button>
            {backToToday}
          </div>

          {completedThisPrompt && (
            <p className="mt-3 text-xs text-gray-500">{t("challenge.todayDone")}</p>
          )}
          {failed && (
            <p role="alert" className="mt-3 text-sm text-red-700">
              {t("challenge.failed")}
            </p>
          )}
        </section>

        {showLanguagePicker && (
          <label className="mt-4 flex items-center gap-2 text-xs font-medium text-gray-500">
            {t("challenge.language")}
            <select
              aria-label={t("challenge.language")}
              value={language}
              onChange={(event) => onLanguageChange(event.target.value as Language)}
              className="min-h-10 cursor-pointer rounded-lg border border-gray-200 bg-white px-2 text-sm text-gray-700 max-md:min-h-11"
            >
              {LANGUAGES.map(({ code, label: name }) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
    </ReaderMain>
  );
}

export default function DailyChallengePage() {
  const { c } = useSearch({ from: "/daily" });
  const environment = useAppEnvironment();
  const navigate = useNavigate();
  const { lang: uiLang, t } = useI18n();
  const { prefs, storage } = environment;

  const [language, setLanguage] = useState<Language>(() => {
    const stored = prefs.read();
    return stored.langChosen ? stored.lang : dictionaryLanguageForUi(uiLang);
  });
  const [now] = useState(() => new Date());
  const [progress, setProgress] = useState(() => readChallengeProgress(storage, dayKey(now)));
  const [starting, setStarting] = useState(false);
  const [failed, setFailed] = useState(false);

  const linked = challengeById(c);
  const missing = c !== undefined && linked === null;
  const located = linked ?? { challenge: challengeForDay(language, now), language };
  const isToday = isTodayChallenge(located, now);
  const completedThisPrompt =
    isToday && progress.completedToday && progress.completedChallengeId === located.challenge.id;
  const streakComplete = isToday && progress.completedToday && !completedThisPrompt;

  const start = async () => {
    setStarting(true);
    setFailed(false);
    prefs.write({ lang: located.language, langChosen: true });
    try {
      const seed = located.challenge.kind === "complete" ? located.challenge.seed : "";
      const id = await createLocalDocument(environment, seed);
      if (!id) {
        setStarting(false);
        setFailed(true);
        return;
      }
      void navigate({
        to: "/d/$id",
        params: { id },
        search: { challenge: located.challenge.id },
      });
    } catch {
      setStarting(false);
      setFailed(true);
    }
  };

  const changeLanguage = (next: Language) => {
    setLanguage(next);
    prefs.write({ lang: next, langChosen: true });
    // the progress is language-independent; re-reading is cheap and picks
    // up a completion from another tab
    setProgress(readChallengeProgress(storage, dayKey(now)));
  };

  const dateLabel = new Intl.DateTimeFormat(UI_LANGUAGE_LOCALES[uiLang], {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(now);

  return (
    <DailyChallengeView
      challenge={located.challenge}
      language={located.language}
      isToday={isToday}
      missing={missing}
      dateLabel={dateLabel}
      progress={progress}
      starting={starting}
      failed={failed}
      showLanguagePicker={linked === null}
      completedThisPrompt={completedThisPrompt}
      streakComplete={streakComplete}
      onStart={() => void start()}
      onLanguageChange={changeLanguage}
      backToToday={
        isToday ? undefined : (
          <Link
            to="/daily"
            className="text-sm font-medium text-violet-700 underline underline-offset-2 transition hover:text-violet-900 max-md:inline-flex max-md:min-h-11 max-md:items-center"
          >
            {t("challenge.backToToday")}
          </Link>
        )
      }
    />
  );
}
