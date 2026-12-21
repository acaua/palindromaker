import { useState } from "react";
import type { ReactNode } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";

import { useAppEnvironment } from "@/components/app-environment-context";
import PageHeading from "@/components/page-heading";
import ReaderMain from "@/components/reader-main";
import { buttonClass, cardClass, eyebrowClass, selectClass } from "@/components/ui";
import WeeklyChallenge from "@/components/weekly-challenge";
import { useI18n } from "@/hooks/use-i18n";
import { useToday } from "@/hooks/use-today";
import { challengeById, challengeForDay, isTodayChallenge } from "@/lib/challenge";
import type { Challenge } from "@/lib/challenge";
import {
  clearChallengeAttempt,
  readChallengeAttempt,
  recordChallengeAttempt,
} from "@/lib/challenge-attempt";
import { readChallengeProgress } from "@/lib/challenge-progress";
import type { ChallengeProgress } from "@/lib/challenge-progress";
import { LANGUAGES } from "@/lib/dictionary";
import type { Language } from "@/lib/dictionary";
import { formatCount, interpolate, UI_LANGUAGE_LOCALES } from "@/lib/i18n";
import { dictionaryLanguageForUi } from "@/lib/language-pair";
import { dayKey } from "@/lib/local-day";
import { countEvent } from "@/lib/goatcounter";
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
  canContinue = false,
  onStart,
  onLanguageChange,
  backToToday,
  children,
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
  canContinue?: boolean;
  onStart: () => void;
  onLanguageChange: (language: Language) => void;
  backToToday?: ReactNode;
  // what follows today's prompt
  children?: ReactNode;
}) {
  const { t, lang } = useI18n();
  const practice = !isToday || streakComplete;
  const label = practice ? t("challenge.practice") : t("challenge.today");
  const startLabel = starting
    ? t("challenge.starting")
    : completedThisPrompt
      ? t("challenge.startAgain")
      : canContinue
        ? t("challenge.continue")
        : t("challenge.start");

  return (
    <ReaderMain>
      <div className="mx-auto w-full max-w-3xl">
        <PageHeading>{t("challenge.title")}</PageHeading>
        {isToday && (
          <p aria-live="polite" className="mt-2 text-sm text-gray-600 md:text-base">
            {dateLabel}
          </p>
        )}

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
          className={`mt-5 p-5 md:mt-6 md:p-6 ${cardClass}`}
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <p className={`${eyebrowClass} text-violet-800`}>{label}</p>
            {!isToday && (
              <p className="text-xs text-gray-500">
                {t("challenge.language")}: {languageLabel(language)}
              </p>
            )}
          </div>

          <h2
            id="daily-challenge-prompt"
            aria-live="polite"
            className="mt-2 text-lg font-semibold break-words text-gray-900 md:text-xl"
          >
            {challenge.title}
          </h2>

          {isToday && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-medium">
              {progress.current > 0 && (
                <span className="rounded-full bg-violet-50 px-2.5 py-1 text-violet-800">
                  {interpolate(t("challenge.streak"), {
                    count: formatCount(lang, progress.current),
                  })}
                </span>
              )}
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
              className={buttonClass({ size: "lg" })}
            >
              {startLabel}
            </button>
            {backToToday}
            {/* the language picker sits with the prompt it changes */}
            {showLanguagePicker && (
              <label className="flex items-center gap-2 text-xs font-medium text-gray-500 sm:ml-auto">
                {t("challenge.language")}
                <select
                  aria-label={t("challenge.language")}
                  value={language}
                  onChange={(event) => onLanguageChange(event.target.value as Language)}
                  className={selectClass}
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

          {completedThisPrompt && (
            <p className="mt-3 text-xs text-gray-500">{t("challenge.todayDone")}</p>
          )}
          {failed && (
            <p role="alert" className="mt-3 text-sm text-red-700">
              {t("challenge.failed")}
            </p>
          )}
        </section>
        {children}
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
  const now = useToday();
  const today = dayKey(now);
  // the progress is a cheap localStorage read; a new day re-renders through
  // `now`, and a language change re-renders through `setLanguage`
  const progress = readChallengeProgress(storage, today);
  const [starting, setStarting] = useState(false);
  const [failed, setFailed] = useState(false);

  const linked = challengeById(c);
  const missing = c !== undefined && linked === null;
  const located = linked ?? { challenge: challengeForDay(language, now), language };
  const isToday = isTodayChallenge(located, now);
  const completedThisPrompt =
    isToday && progress.completedToday && progress.completedChallengeId === located.challenge.id;
  const streakComplete = isToday && progress.completedToday && !completedThisPrompt;

  // A document still counts while indexed, or while it is this window's (or
  // the browser's last) unindexed pending draft.
  const attemptAlive = (id: string): boolean => {
    const { documents, windowSession } = environment;
    return (
      documents.meta(id) !== null ||
      windowSession.read().pendingDocId === id ||
      prefs.read().pendingDocId === id
    );
  };
  const storedAttempt = readChallengeAttempt(storage, today, located.challenge.id);
  const canContinue = !completedThisPrompt && storedAttempt !== null && attemptAlive(storedAttempt);

  const start = async () => {
    const liveAttempt =
      !completedThisPrompt && storedAttempt !== null && attemptAlive(storedAttempt)
        ? storedAttempt
        : null;
    if (liveAttempt !== null) {
      countEvent("challenge-start");
      void navigate({
        to: "/d/$id",
        params: { id: liveAttempt },
        search: { challenge: located.challenge.id },
      });
      return;
    }
    if (storedAttempt !== null) clearChallengeAttempt(storage, today, located.challenge.id);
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
      recordChallengeAttempt(storage, {
        day: today,
        challengeId: located.challenge.id,
        docId: id,
      });
      countEvent("challenge-start");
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
      canContinue={canContinue}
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
    >
      <WeeklyChallenge />
    </DailyChallengeView>
  );
}
