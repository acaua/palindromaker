import { Link } from "@tanstack/react-router";

import { buttonClass, cardClass } from "@/components/ui";
import { useI18n } from "@/hooks/use-i18n";
import { COMMUNITY_PACK } from "@/lib/community/challenges";
import { interpolate } from "@/lib/i18n";

const LIGA_AGIL_URL = "https://bsky.app/profile/ligaagil.bsky.social";

const linkClass =
  "rounded font-medium text-second underline-offset-2 hover:underline max-md:inline-flex max-md:min-h-11 max-md:items-center";

const PAST = [...COMMUNITY_PACK.challenges].sort((left, right) => right.number - left.number);

// Liga Ágil's weekly challenge. Nobody updates the app every week, so it makes
// no claim about which one is open: the current one is always a link to where
// it is announced, and the pack only lists earlier ones (ADR-0015).
export default function WeeklyChallenge() {
  const { t } = useI18n();
  return (
    <section aria-labelledby="weekly-challenge" className="mt-3">
      <div className={`px-5 py-4 ${cardClass}`}>
        <h2 id="weekly-challenge" className="text-lg font-semibold text-main">
          {t("community.title")}
        </h2>
        <p className="mt-1 text-sm leading-5 text-muted">{t("community.hint")}</p>
        <div className="mt-2 -ml-3 flex flex-wrap">
          <a
            href={LIGA_AGIL_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClass({ variant: "link", size: "sm" })}
          >
            {t("community.current")}
          </a>
          <Link to="/" className={buttonClass({ variant: "link", size: "sm" })}>
            {t("community.write")}
          </Link>
        </div>
      </div>
      <details className="mt-1 px-1.5">
        <summary className="w-fit cursor-pointer rounded py-3 text-sm font-semibold text-second hover:text-main">
          {t("community.past")}
        </summary>
        <ul className="space-y-2 text-sm max-md:space-y-0">
          {PAST.map(({ number, announcement, results }) => {
            const label = interpolate(t("community.challengeLabel"), { number: String(number) });
            return (
              <li key={number} className="flex flex-wrap gap-x-4">
                <a
                  href={announcement}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={linkClass}
                >
                  {label}
                </a>
                {results !== undefined && (
                  <a
                    href={results}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${t("community.results")} — ${label}`}
                    className={linkClass}
                  >
                    {t("community.results")}
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      </details>
    </section>
  );
}
