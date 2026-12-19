import { useId, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";

import { RetryLine, ThrottledRetry } from "@/components/retry-line";
import { buttonClass, cardClass } from "@/components/ui";
import { useBlueskyThread } from "@/hooks/use-bluesky-thread";
import { useI18n } from "@/hooks/use-i18n";
import { useInView } from "@/hooks/use-in-view";
import type { BlueskyPost } from "@/lib/bluesky-api";
import { postHash } from "@/lib/bluesky-post";
import { THREAD_LIST_LIMIT, palindromeExcerpt, threadPalindromes } from "@/lib/bluesky-thread";
import { formatCount, interpolate } from "@/lib/i18n";
import { prefersReducedData } from "@/lib/network-info";

// The palindromes a post's replies contain, under the reader's own palindrome.
// The replies are a second request and most readers never scroll this far, so
// the query waits until the end of the reader nears the viewport. The section
// itself only exists once there is something to show — a post with no reply
// palindromes stays as clean as before — which is why the visibility gate is
// the one thing always rendered.
export default function ThreadPalindromes({ post }: { post: BlueskyPost }) {
  const { lang, t } = useI18n();
  const headingId = useId();
  const sentinelRef = useRef<HTMLDivElement>(null);
  // Save-Data turns the automatic read into an explicit one, the same rule the
  // word finder's dictionary preload follows.
  const reduced = prefersReducedData();
  const [requested, setRequested] = useState(false);
  const [retried, setRetried] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const inView = useInView(sentinelRef, {
    enabled: post.replyCount > 0,
    rootMargin: "200px",
  });
  const enabled = requested || (inView && !reduced);
  const { status, page, failure, retry } = useBlueskyThread(post.uri, enabled);
  // a retry is a loading state the reader asked for: showing it keeps the
  // section in place instead of letting it disappear and come back
  const retryInPlace = () => {
    setRetried(true);
    retry();
  };
  const rows = useMemo(
    () =>
      page
        ? threadPalindromes(page.replies, {
            truncated: page.truncated,
            limit: showAll ? Number.POSITIVE_INFINITY : THREAD_LIST_LIMIT,
          })
        : null,
    [page, showAll],
  );

  if (post.replyCount === 0) return null;

  const showLoad = reduced && !requested;
  const showLoading = (requested || retried) && status === "loading";
  const showFailure = !showLoad && status === "failed" && failure !== null;
  const showRows =
    !showLoad &&
    !showFailure &&
    rows !== null &&
    (rows.total > 0 || rows.hidden > 0 || rows.truncated);
  const visible = showLoad || showLoading || showFailure || showRows;

  const allHidden =
    rows !== null && rows.total === 0 && rows.replies > 0 && rows.hidden === rows.replies;
  const collapsed = rows !== null && !showAll && rows.total > rows.items.length;
  const headline =
    rows === null
      ? null
      : collapsed
        ? interpolate(t("thread.showing"), {
            shown: formatCount(lang, rows.items.length),
            total: formatCount(lang, rows.total),
          })
        : rows.total === 1
          ? interpolate(t("thread.countOne"), { count: formatCount(lang, rows.total) })
          : interpolate(t("thread.countMany"), { count: formatCount(lang, rows.total) });
  const hiddenLine =
    rows !== null && rows.hidden > 0
      ? interpolate(rows.hidden === 1 ? t("thread.hiddenOne") : t("thread.hiddenMany"), {
          count: formatCount(lang, rows.hidden),
        })
      : null;

  return (
    <>
      {/* a zero-height target, because the section it gates may not exist yet */}
      <div ref={sentinelRef} aria-hidden="true" className="h-px" />
      {visible && (
        <section aria-labelledby={headingId} className="mt-8 border-t border-gray-200 pt-6">
          <h2 id={headingId} className="text-base font-semibold text-gray-900">
            {t("thread.title")}
          </h2>

          {showLoad && (
            <button
              type="button"
              onClick={() => setRequested(true)}
              className={`mt-2 ${buttonClass({ variant: "link", size: "sm" })}`}
            >
              {t("thread.load")}
            </button>
          )}

          {showLoading && (
            <p role="status" className="mt-2 text-sm text-gray-500">
              {t("thread.loading")}
            </p>
          )}

          {showFailure && failure !== null && (
            <div className="mt-2">
              {failure.reason === "rateLimited" ? (
                <ThrottledRetry throttle={failure} onRetry={retryInPlace} />
              ) : failure.reason === "notFound" ? (
                // the post vanished mid-read: retrying cannot bring it back
                <p className="mt-2 text-sm text-gray-500" role="status">
                  {t("thread.gone")}
                </p>
              ) : (
                <RetryLine
                  message={failure.reason === "offline" ? t("thread.offline") : t("thread.error")}
                  tone="error"
                  onRetry={retryInPlace}
                  retryLabel={t("thread.retry")}
                />
              )}
            </div>
          )}

          {showRows && rows !== null && (
            <>
              {!allHidden && (rows.total > 0 || rows.hidden > 0) && (
                <p className="mt-1 text-sm text-gray-600" role="status">
                  {rows.total > 0 && headline}
                  {rows.total > 0 && hiddenLine !== null && " · "}
                  {hiddenLine}
                </p>
              )}

              {rows.truncated && (
                <p className="mt-1 text-sm text-gray-500">{t("thread.truncated")}</p>
              )}

              {rows.total === 0 && (
                <p className="mt-2 text-sm text-gray-500" role="status">
                  {allHidden ? t("thread.allHidden") : t("thread.empty")}
                </p>
              )}

              {rows.items.length > 0 && (
                <>
                  <ul className="mt-3 list-none space-y-2 p-0">
                    {rows.items.map((item) => (
                      <li key={item.post.uri} className={`p-3 ${cardClass}`}>
                        <p className="font-mono text-sm break-words text-emerald-950">
                          {item.view.palindrome}
                        </p>
                        <p className="mt-1 line-clamp-2 text-xs break-words text-gray-600">
                          {item.view.segments.map((segment) =>
                            segment.annotation ? (
                              <span key={segment.start} className="text-gray-600">
                                {segment.text}
                              </span>
                            ) : (
                              <span key={segment.start}>{segment.text}</span>
                            ),
                          )}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                          <p className="min-w-0 truncate text-xs text-gray-500">
                            @{item.post.author.handle}
                            {item.alsoPosted > 0 && (
                              <>
                                {" · "}
                                {interpolate(
                                  t(
                                    item.alsoPosted === 1
                                      ? "thread.alsoPostedOne"
                                      : "thread.alsoPostedMany",
                                  ),
                                  { count: formatCount(lang, item.alsoPosted) },
                                )}
                              </>
                            )}
                          </p>
                          <Link
                            to="/p"
                            hash={postHash(item.post.uri)}
                            aria-label={interpolate(t("thread.readAbout"), {
                              palindrome: palindromeExcerpt(item.view.palindrome ?? ""),
                              handle: item.post.author.handle,
                            })}
                            className="shrink-0 rounded-lg px-2 py-1.5 text-xs font-medium text-violet-700 hover:bg-gray-100 max-md:min-h-11"
                          >
                            {t("thread.read")}
                          </Link>
                        </div>
                      </li>
                    ))}
                  </ul>
                  {rows.total > THREAD_LIST_LIMIT && (
                    <button
                      type="button"
                      onClick={() => setShowAll(!showAll)}
                      className={`mt-2 ${buttonClass({ variant: "link", size: "sm" })}`}
                    >
                      {showAll
                        ? t("thread.showFewer")
                        : interpolate(t("thread.showAll"), {
                            count: formatCount(lang, rows.total),
                          })}
                    </button>
                  )}
                </>
              )}
            </>
          )}
        </section>
      )}
    </>
  );
}
