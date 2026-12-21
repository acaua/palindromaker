import { useEffect, useRef } from "react";
import { Link, useSearch } from "@tanstack/react-router";

import CommunityPostEmbed from "@/components/community-post-embed";
import DiscoverTabs from "@/components/discover-tabs";
import PageHeading from "@/components/page-heading";
import ReaderMain from "@/components/reader-main";
import { buttonClass, cardClass } from "@/components/ui";
import { useCommunityClock } from "@/hooks/use-community-clock";
import { useI18n } from "@/hooks/use-i18n";
import { COMMUNITY_PACK } from "@/lib/community/challenges";
import { communityChallengeByNumber } from "@/lib/community/pack";
import {
  displayTags,
  formatCommunityDay,
  formatCommunityInstant,
} from "@/lib/community/presentation";
import { communityNumberFromParam } from "@/lib/community/search";
import { communityStatus, isCommunityPackStale } from "@/lib/community/status";
import type { CommunityChallenge, CommunityPack, CommunityStatus } from "@/lib/community/types";
import { interpolate } from "@/lib/i18n";
import type { MessageKey } from "@/lib/i18n";
import { resetPageView } from "@/lib/page-focus";

const LIGA_AGIL_BLUESKY_URL = "https://bsky.app/profile/ligaagil.bsky.social";

const STATUS_KEYS: Record<CommunityStatus, MessageKey> = {
  upcoming: "community.statusUpcoming",
  open: "community.statusOpen",
  closed: "community.statusClosed",
};

const STATUS_CLASSES: Record<CommunityStatus, string> = {
  upcoming: "bg-violet-50 text-violet-800",
  open: "bg-emerald-50 text-emerald-800",
  closed: "bg-gray-100 text-gray-700",
};

const externalLinkClass = buttonClass({ variant: "secondary", size: "sm" });

function CommunityCard({
  challenge,
  now,
  linked = true,
  embed = false,
}: {
  challenge: CommunityChallenge;
  now: Date;
  linked?: boolean;
  embed?: boolean;
}) {
  const { lang, t } = useI18n();
  const status = communityStatus(challenge, now);
  const tags = displayTags(challenge, status);
  const label = interpolate(t("community.challengeLabel"), {
    number: String(challenge.number),
  });
  const hasDetails =
    challenge.date !== undefined ||
    challenge.closesAt !== undefined ||
    challenge.curator !== undefined;

  return (
    <article className={`p-4 md:p-5 ${cardClass}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="text-base font-semibold text-gray-900 md:text-lg">
          {linked ? (
            <Link
              to="/community"
              search={{ community: challenge.number }}
              className="rounded underline-offset-2 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 max-md:inline-flex max-md:min-h-11 max-md:items-center"
            >
              {label}
            </Link>
          ) : (
            label
          )}
        </h2>
        <span
          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_CLASSES[status]}`}
        >
          {t(STATUS_KEYS[status])}
        </span>
      </div>

      {status === "closed" && (
        <p className="mt-1 text-xs text-gray-600">{t("community.practiceOnly")}</p>
      )}

      {hasDetails && (
        <ul className="mt-3 space-y-1 text-sm text-gray-600">
          {challenge.date !== undefined && (
            <li>
              {interpolate(t("community.date"), {
                date: formatCommunityDay(challenge.date, lang),
              })}
            </li>
          )}
          {challenge.closesAt !== undefined && (
            <li>
              {interpolate(t("community.closesAt"), {
                date: formatCommunityInstant(challenge.closesAt, lang),
              })}
            </li>
          )}
          {challenge.curator !== undefined && (
            <li>
              {interpolate(t("community.curator"), {
                handle: challenge.curator,
              })}
            </li>
          )}
        </ul>
      )}

      {tags.length > 0 && (
        <ul aria-label={t("community.tags")} className="mt-3 flex flex-wrap gap-2">
          {tags.map((tag) => (
            <li
              key={tag}
              className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-700"
            >
              {tag}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <a
          href={challenge.announcement}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${t("community.announcement")} — ${label}`}
          className={externalLinkClass}
        >
          {t("community.announcement")}
        </a>
        {challenge.results !== undefined && (
          <a
            href={challenge.results}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${t("community.results")} — ${label}`}
            className={externalLinkClass}
          >
            {t("community.results")}
          </a>
        )}
      </div>

      {embed && <CommunityPostEmbed challenge={challenge} />}
    </article>
  );
}

// The view takes its clock as a prop so DOM tests can pin a status boundary
// without a router or the wall clock.
export function CommunityView({
  pack,
  now,
  requested,
}: {
  pack: CommunityPack;
  now: Date;
  requested?: string | number;
}) {
  const { lang, t } = useI18n();
  const stale = isCommunityPackStale(pack, now);
  const requestedNumber = requested === undefined ? undefined : communityNumberFromParam(requested);
  const selected =
    requestedNumber === undefined ? undefined : communityChallengeByNumber(pack, requestedNumber);
  const missing = requested !== undefined && selected === undefined;
  const ordered = [...pack.challenges].sort((left, right) => right.number - left.number);

  return (
    <ReaderMain>
      <div className="mx-auto w-full max-w-3xl">
        <DiscoverTabs />
        <PageHeading>{t("community.title")}</PageHeading>
        <p className="mt-2 max-w-xl text-sm leading-5 text-gray-600 md:mt-3 md:text-base md:leading-6">
          {t("community.hint")}
        </p>
        <p className="mt-1 max-w-xl text-xs text-gray-500 md:text-sm">
          {t("community.practiceNote")}
        </p>
        <p className="mt-2 text-xs text-gray-500 md:text-sm">
          {interpolate(t("community.updated"), {
            date: formatCommunityDay(pack.lastUpdated, lang),
          })}
          {pack.nextExpected !== undefined && (
            <>
              {" · "}
              {interpolate(t(stale ? "community.wasExpected" : "community.nextExpected"), {
                date: formatCommunityDay(pack.nextExpected, lang),
              })}
            </>
          )}
        </p>

        {stale && (
          <div
            role="status"
            className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
          >
            <p>{t("community.stale")}</p>
            <p className="mt-1">
              <a
                href={LIGA_AGIL_BLUESKY_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded font-medium underline underline-offset-2 hover:text-amber-950 max-md:inline-flex max-md:min-h-11 max-md:items-center"
              >
                {t("community.staleLink")}
              </a>
            </p>
          </div>
        )}

        {missing && (
          <p
            role="alert"
            className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
          >
            {t("community.missing")}
          </p>
        )}

        {requested !== undefined && (
          <p className="mt-4">
            <Link to="/community" className={buttonClass({ variant: "ghost", size: "sm" })}>
              {t("community.back")}
            </Link>
          </p>
        )}

        {selected !== undefined ? (
          <div className="mt-4">
            <CommunityCard challenge={selected} now={now} linked={false} embed />
          </div>
        ) : !missing ? (
          ordered.length === 0 ? (
            <p role="status" className="mt-5 text-sm text-gray-500">
              {t("community.empty")}
            </p>
          ) : (
            <ol className="mt-5 space-y-4">
              {ordered.map((challenge) => (
                <li key={challenge.number}>
                  <CommunityCard challenge={challenge} now={now} />
                </li>
              ))}
            </ol>
          )
        ) : null}
      </div>
    </ReaderMain>
  );
}

export default function CommunityPage() {
  const { community } = useSearch({ from: "/community" });
  const now = useCommunityClock(COMMUNITY_PACK);
  const requestedRef = useRef(community);

  // A same-route selection change does not remount the page, so mirror
  // RouteFocus: bring the heading into focus as the detail view opens.
  useEffect(() => {
    if (requestedRef.current === community) return;
    requestedRef.current = community;
    resetPageView();
  }, [community]);

  return <CommunityView pack={COMMUNITY_PACK} now={now} requested={community} />;
}
