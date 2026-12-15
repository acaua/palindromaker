import { useId, useMemo, useState } from "react";

import BlueskyEmbed from "@/components/bluesky-embed";
import { buttonClass } from "@/components/ui";
import { useBlueskyPost } from "@/hooks/use-bluesky-post";
import { useI18n } from "@/hooks/use-i18n";
import { communityAnnouncementRef } from "@/lib/community/embed";
import type { CommunityChallenge } from "@/lib/community/types";
import { surfaceView } from "@/lib/bluesky-surface";

// The detail view's opt-in embed: nothing is fetched and no iframe is created
// until the reader explicitly asks for the post. Once open, the existing
// Bluesky post pipeline resolves the handle, fetches the post, applies the
// reader's moderation policy and renders the official embed only when the
// post is available and unrestricted.
export default function CommunityPostEmbed({ challenge }: { challenge: CommunityChallenge }) {
  const { t } = useI18n();
  const ref = useMemo(() => communityAnnouncementRef(challenge), [challenge]);
  const [open, setOpen] = useState(false);
  const regionId = useId();
  const hintId = useId();
  const state = useBlueskyPost(open ? ref : null);
  const view = useMemo(
    () => (state.post ? surfaceView(state.post, "reader").view : null),
    [state.post],
  );

  if (ref === null) return null;

  const restricted = view?.restricted ?? false;
  const failureMessage =
    state.failure?.reason === "notFound"
      ? t("post.notFound")
      : state.failure?.reason === "badRequest"
        ? t("post.badRequest")
        : state.failure?.reason === "offline"
          ? t("post.offline")
          : t("post.error");

  return (
    <div className="mt-4 max-w-[600px]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={regionId}
          aria-describedby={open ? undefined : hintId}
          onClick={() => setOpen((value) => !value)}
          className={buttonClass({ variant: "secondary", size: "sm" })}
        >
          {open ? t("community.hidePost") : t("community.showPost")}
        </button>
        {!open && (
          <p id={hintId} className="text-xs text-gray-500">
            {t("community.embedHint")}
          </p>
        )}
      </div>
      <div id={regionId} hidden={!open} className="mt-4">
        {open &&
          (state.status === "failed" ? (
            <div>
              <p role="status" className="text-sm leading-6 text-gray-600">
                {failureMessage}
              </p>
              <button
                type="button"
                onClick={state.retry}
                className={`mt-3 ${buttonClass({ size: "sm" })}`}
              >
                {t("post.retry")}
              </button>
            </div>
          ) : state.status === "ready" && state.post ? (
            restricted ? (
              <p role="status" className="text-sm leading-6 text-gray-600">
                {t("post.restricted")}
              </p>
            ) : (
              <BlueskyEmbed uri={state.post.uri} title={t("post.embedTitle")} />
            )
          ) : (
            <p role="status" className="text-sm leading-6 text-gray-600">
              {t("post.loading")}
            </p>
          ))}
      </div>
    </div>
  );
}
