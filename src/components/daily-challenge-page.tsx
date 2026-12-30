import { useState } from "react";
import type { ReactNode } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { CheckIcon } from "@heroicons/react/24/solid";

import { useAppEnvironment } from "@/components/app-environment-context";
import PageHeading from "@/components/page-heading";
import ReaderMain from "@/components/reader-main";
import { buttonClass, eyebrowClass } from "@/components/ui";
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
        <PageHeading>{t("nav.daily")}</PageHeading>

        {missing && (
          <p
            role="alert"
            className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
          >
            {t("challenge.missing")}
          </p>
        )}

        <section
          aria-labelledby="daily-challenge-prompt"
          className="mt-4 rounded-sheet bg-main p-5 text-white md:p-7"
        >
          <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${eyebrowClass}`}>
            {isToday && <p aria-live="polite">{dateLabel}</p>}
            {practice && <p>{t("challenge.practice")}</p>}
            {!isToday && (
              <p className="font-normal">
                {t("challenge.language")}: {languageLabel(language)}
              </p>
            )}
            {(completedThisPrompt || streakComplete) && (
              <p className="inline-flex items-center gap-1 rounded-full bg-second-tint px-2.5 py-0.5 text-second">
                <CheckIcon aria-hidden="true" className="h-4 w-4" />
                {t(completedThisPrompt ? "challenge.completedToday" : "challenge.streakComplete")}
              </p>
            )}
          </div>

          <h2
            id="daily-challenge-prompt"
            aria-live="polite"
            className="mt-2.5 max-w-[17em] text-[1.75rem] leading-[1.15] font-extrabold tracking-tight break-words md:text-[2.125rem]"
          >
            {challenge.title}
          </h2>

          {practice && (
            <p className="mt-3 text-sm">
              {isToday ? t("challenge.streakCompleteNote") : t("challenge.practiceNote")}
            </p>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2">
            <button
              type="button"
              onClick={onStart}
              disabled={starting}
              className={buttonClass({ variant: "inverse", size: "lg" })}
            >
              {startLabel}
            </button>
            {backToToday}
          </div>

          {completedThisPrompt && <p className="mt-3 text-sm">{t("challenge.todayDone")}</p>}
          {failed && (
            <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
              {t("challenge.failed")}
            </p>
          )}
        </section>

        {(isToday || showLanguagePicker) && (
          <div className="mt-2 flex min-h-11 flex-wrap items-center gap-x-6 px-1.5 text-muted">
            {isToday && progress.current > 0 && (
              <p>
                {interpolate(t("challenge.streak"), {
                  count: formatCount(lang, progress.current),
                })}
              </p>
            )}
            {isToday && progress.longest > 0 && progress.longest !== progress.current && (
              <p>
                {interpolate(t("challenge.longest"), {
                  count: formatCount(lang, progress.longest),
                })}
              </p>
            )}
            {showLanguagePicker && (
              <select
                aria-label={t("challenge.language")}
                title={t("challenge.language")}
                value={language}
                onChange={(event) => onLanguageChange(event.target.value as Language)}
                className="ml-auto field-sizing-content min-h-11 cursor-pointer rounded-full px-1 font-semibold text-second hover:text-main"
              >
                {LANGUAGES.map(({ code, label: name }) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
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
            className="rounded text-sm font-medium text-white underline underline-offset-2 focus-visible:outline-white max-md:inline-flex max-md:min-h-11 max-md:items-center"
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
