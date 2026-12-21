import type { ReactNode } from "react";

import { eyebrowClass } from "@/components/ui";
import type { Challenge, ChallengeStatus } from "@/lib/challenge";
import { formatCount, interpolate } from "@/lib/i18n";
import type { MessageKey, UiLanguage } from "@/lib/i18n";
import { useI18n } from "@/hooks/use-i18n";

type Translate = (key: MessageKey) => string;

const statusText = (
  t: Translate,
  lang: UiLanguage,
  challenge: Challenge,
  status: ChallengeStatus,
  counts: boolean,
  streak: number,
): string => {
  switch (status) {
    case "met":
      if (!counts) return t("challenge.practiceComplete");
      if (streak > 0) {
        return interpolate(t("challenge.completeStreak"), {
          count: formatCount(lang, streak),
        });
      }
      return t("challenge.complete");
    case "noLetters":
      return t("challenge.noLetters");
    case "notPalindrome":
      return t("challenge.notPalindrome");
    case "missingWord":
      return challenge.kind === "contains"
        ? interpolate(t("challenge.missingWord"), { word: challenge.word })
        : t("challenge.notPalindrome");
    case "wrongStart":
      return challenge.kind === "complete"
        ? interpolate(t("challenge.completeSeed"), { seed: challenge.seed })
        : challenge.kind === "starts"
          ? interpolate(t("challenge.wrongStart"), { word: challenge.word })
          : t("challenge.notPalindrome");
    case "wrongEnd":
      return challenge.kind === "ends"
        ? interpolate(t("challenge.wrongEnd"), { word: challenge.word })
        : t("challenge.notPalindrome");
    case "wrongCenter":
      return challenge.kind === "center"
        ? interpolate(t("challenge.wrongCenter"), { center: challenge.center })
        : t("challenge.notPalindrome");
    case "tooShort":
      return challenge.kind === "length"
        ? interpolate(t("challenge.tooShort"), { count: formatCount(lang, challenge.min) })
        : t("challenge.notPalindrome");
    case "tooLong":
      return challenge.kind === "length"
        ? interpolate(t("challenge.tooLong"), { count: formatCount(lang, challenge.max) })
        : t("challenge.notPalindrome");
  }
};

// The one piece of challenge UI in the editor: a slim strip above the card,
// present only while a challenge is attached to this document. It never
// edits the text; the checker and the banner's status do the work.
export default function ChallengeBanner({
  challenge,
  status,
  counts,
  streak,
  share,
}: {
  challenge: Challenge;
  status: ChallengeStatus;
  // whether completing this prompt can extend today's streak
  counts: boolean;
  streak: number;
  // the Share control, offered only once the prompt is met
  share?: ReactNode;
}) {
  const { t, lang } = useI18n();
  const met = status === "met";
  const tone = met
    ? "border-emerald-200 bg-emerald-50 text-emerald-950"
    : counts
      ? "border-violet-200 bg-violet-50 text-violet-950"
      : "border-gray-200 bg-gray-50 text-gray-800";
  const labelClass = met ? "text-emerald-800" : counts ? "text-violet-800" : "text-gray-600";

  return (
    <section
      aria-labelledby="challenge-banner-label"
      className={`mt-5 rounded-xl border px-4 py-3 ${tone}`}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p id="challenge-banner-label" className={`${eyebrowClass} ${labelClass}`}>
          {counts ? t("challenge.today") : t("challenge.practice")}
        </p>
        {counts && streak > 0 && (
          <p className={`text-xs font-medium ${labelClass}`}>
            {interpolate(t("challenge.streak"), { count: formatCount(lang, streak) })}
          </p>
        )}
        {!counts && <p className={`text-xs ${labelClass}`}>{t("challenge.practiceNote")}</p>}
      </div>
      <p className="mt-1 text-sm font-medium break-words md:text-base">{challenge.title}</p>
      <p role="status" aria-live="polite" className="mt-1 text-sm">
        {statusText(t, lang, challenge, status, counts, streak)}
      </p>
      {met && share && <div className="mt-3">{share}</div>}
    </section>
  );
}
