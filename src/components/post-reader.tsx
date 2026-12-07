import { useEffect, useMemo, useRef } from "react";
import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { LinkIcon } from "@heroicons/react/24/solid";

import BlueskyEmbed from "@/components/bluesky-embed";
import CopyButton from "@/components/copy-button";
import PageHeading from "@/components/page-heading";
import Reader from "@/components/reader";
import ThreadPalindromes from "@/components/thread-palindromes";
import { useI18n } from "@/hooks/use-i18n";
import { useBlueskyPost } from "@/hooks/use-bluesky-post";
import { surfaceView } from "@/lib/bluesky-surface";
import { postPageUrl } from "@/lib/bluesky-post";
import type { PostRef } from "@/lib/bluesky-post";
import { interpolate } from "@/lib/i18n";

// The post view is one 600px column: the official embed is designed for
// that width, and the hint, reader and links all align to it. No vertical
// auto-margin, so the content sits against the top rather than floating.
const COLUMN = "mx-auto w-full max-w-[600px]";

const Notice = ({ text }: { text: string }) => {
  const { t } = useI18n();
  return (
    <div className="mt-6">
      <PageHeading>{t("post.title")}</PageHeading>
      <p className="mt-4 text-sm leading-6 text-gray-600 md:text-base md:leading-7">{text}</p>
    </div>
  );
};

// the shared shape of the two "no reader" cases: a notice plus the links
const NoticeBlock = ({ text, links }: { text: string; links: ReactNode }) => (
  <>
    <Notice text={text} />
    <div className="mt-4 flex flex-wrap items-center justify-center gap-2">{links}</div>
  </>
);

// The post-view half of a #b= link: the original post as an official
// embed, and — only the palindrome the post contains — in the same
// reader the #t= path uses. A post with no palindrome (or a restricted
// one) still shows its embed, just without a reader.
export default function PostReader({
  input,
  announce = false,
}: {
  input: PostRef;
  // true when the post arrived in-app — the paste form navigating to this
  // same route with a new hash — so the resolved post is announced
  announce?: boolean;
}) {
  const { t } = useI18n();
  const { status, post, failure, retry } = useBlueskyPost(input);
  // computed once per post: restricted, the palindrome, and the fallback
  // notice all come from the one post view (the card asks the same)
  const view = useMemo(() => (post ? surfaceView(post, "reader").view : null), [post]);
  const restricted = view?.restricted ?? false;
  const extracted = view?.palindrome ?? null;

  // A fresh load or a warm-cache navigation mounts without `announce`, so
  // the heading keeps the browser's focus (the reader never autofocuses —
  // ADR-0005, and the #t= reader follows the same rule). An in-app
  // arrival is the exception: the paste form navigates to this same route
  // with a new hash, so the moment the post resolves (or fails) the
  // heading takes focus and is announced. With a reader present that
  // heading is the reader's own, so the same effect announces it either
  // way.
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!announce) return;
    if (status === "loading" || status === "idle") return;
    rootRef.current?.querySelector<HTMLElement>("h1")?.focus();
  }, [announce, status]);

  if (status !== "ready" || !post) {
    const failed = status === "failed";
    const message = !failed
      ? t("post.loading")
      : failure?.reason === "notFound"
        ? t("post.notFound")
        : failure?.reason === "badRequest"
          ? t("post.badRequest")
          : failure?.reason === "offline"
            ? t("post.offline")
            : t("post.error");
    return (
      <div ref={rootRef} className={COLUMN}>
        <PageHeading>{t("post.title")}</PageHeading>
        <p role="status" className="mt-4 text-sm leading-6 text-gray-600 md:text-base md:leading-7">
          {message}
        </p>
        {failed && (
          <button
            type="button"
            onClick={retry}
            className="mt-4 cursor-pointer rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-violet-700 max-md:min-h-11"
          >
            {t("post.retry")}
          </button>
        )}
      </div>
    );
  }

  const pageUrl = postPageUrl(post.uri, post.author.handle);
  const links = (
    <>
      <CopyButton
        label={t("post.copyLink")}
        title={t("post.copyLink")}
        copiedLabel={t("share.copied")}
        className="max-md:min-h-11"
        icon={<LinkIcon aria-hidden="true" className="h-4 w-4 text-gray-500" />}
        getText={() => location.href}
      />
      <Link
        to="/explore"
        search={{ account: post.author.did }}
        className="inline-flex items-center rounded-lg px-2 py-1.5 text-sm font-medium text-violet-700 hover:bg-gray-100 max-md:min-h-11"
      >
        {interpolate(t("post.moreByAuthor"), { handle: post.author.handle })}
      </Link>
      {pageUrl && (
        <a
          href={pageUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center rounded-lg px-2 py-1.5 text-sm font-medium text-violet-700 hover:bg-gray-100 max-md:min-h-11"
        >
          {t("post.viewOnBluesky")}
        </a>
      )}
    </>
  );

  return (
    <div ref={rootRef} className={COLUMN}>
      <BlueskyEmbed uri={post.uri} title={t("post.embedTitle")} />
      {restricted ? (
        <NoticeBlock text={t("post.restricted")} links={links} />
      ) : extracted ? (
        <Reader text={extracted} extraFooter={links} hint={t("post.hint")} />
      ) : (
        <NoticeBlock text={t("post.noPalindrome")} links={links} />
      )}
      {/* a restricted post withholds its palindrome, so there is nothing to
          compare a reply against; the notice above already says why. The key
          resets the section's in-view gate and expansion per post: a cached
          post renders without unmounting, and state must not leak across. */}
      {!restricted && <ThreadPalindromes key={post.uri} post={post} />}
    </div>
  );
}
