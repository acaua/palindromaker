import { Link } from "@tanstack/react-router";
import {
  ArrowPathRoundedSquareIcon,
  ChatBubbleLeftIcon,
  HeartIcon,
} from "@heroicons/react/24/solid";

import { useI18n } from "@/hooks/use-i18n";
import { formatCount } from "@/lib/i18n";
import { postHash } from "@/lib/bluesky-post";
import type { SurfacePost } from "@/lib/bluesky-surface";
import { formatRelativeTime } from "@/lib/relative-time";

export default function BlueskyPostCard({
  item,
  showPalindrome = false,
  linkAuthor = true,
}: {
  item: SurfacePost;
  showPalindrome?: boolean;
  linkAuthor?: boolean;
}) {
  const { post, view } = item;
  const { lang, t } = useI18n();
  const relative = formatRelativeTime(post.createdAt, lang);
  const actionLabel = view.palindrome ? t("post.viewPalindromeCard") : t("post.viewCard");
  const engagement = [
    {
      key: "likes",
      label: t("post.likes"),
      value: post.likeCount,
      icon: <HeartIcon aria-hidden="true" className="h-3.5 w-3.5" />,
    },
    {
      key: "reposts",
      label: t("post.reposts"),
      value: post.repostCount,
      icon: <ArrowPathRoundedSquareIcon aria-hidden="true" className="h-3.5 w-3.5" />,
    },
    {
      key: "replies",
      label: t("post.replies"),
      value: post.replyCount,
      icon: <ChatBubbleLeftIcon aria-hidden="true" className="h-3.5 w-3.5" />,
    },
  ] as const;
  const hasEngagement = engagement.some(({ value }) => value > 0);

  return (
    <li className="flex min-w-0 flex-col rounded-sheet bg-white p-4">
      <header className="flex items-center gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-main">
            {post.author.displayName ?? `@${post.author.handle}`}
          </p>
          {linkAuthor ? (
            <Link
              to="/explore"
              search={{ account: post.author.did }}
              className="flex items-center text-xs text-muted hover:text-second max-md:min-h-11"
            >
              <span className="truncate min-w-0">@{post.author.handle}</span>
            </Link>
          ) : (
            <p className="truncate text-xs text-muted">@{post.author.handle}</p>
          )}
        </div>
        {view.palindrome && (
          <span className="ml-auto shrink-0 rounded-full bg-second-tint px-2 py-0.5 text-xs font-medium text-second">
            {t("post.palindromeBadge")}
          </span>
        )}
      </header>
      {showPalindrome && view.palindrome && (
        <div className="mt-2 rounded-xl bg-second-tint px-3 py-2">
          <p className="text-xs font-medium text-second">{t("post.palindromeLabel")}</p>
          <p className="mt-1 palindrome-text text-base break-words text-main">{view.palindrome}</p>
        </div>
      )}
      <p className="mt-2 line-clamp-6 text-sm whitespace-pre-wrap break-words text-main">
        {showPalindrome && <span className="sr-only">{t("post.originalLabel")}: </span>}
        {view.segments.map((segment) =>
          segment.annotation ? (
            <span key={segment.start} className="text-muted">
              {segment.text}
            </span>
          ) : (
            <span key={segment.start}>{segment.text}</span>
          ),
        )}
      </p>
      <div className="mt-auto pt-3">
        {relative && (
          <time dateTime={post.createdAt} className="block text-xs text-muted">
            {relative}
          </time>
        )}
        {hasEngagement && (
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            {engagement.map(({ key, label, value, icon }) =>
              value > 0 ? (
                <span key={key} className="inline-flex items-center gap-1">
                  {icon}
                  <span className="sr-only">{label}: </span>
                  {formatCount(lang, value)}
                </span>
              ) : null,
            )}
          </p>
        )}
        <Link
          to="/p"
          hash={postHash(post.uri)}
          aria-label={`${actionLabel} — @${post.author.handle}`}
          className="mt-2 flex w-full cursor-pointer items-center justify-center rounded-full bg-page px-3 py-2 text-sm font-medium text-second transition hover:bg-second-tint max-md:min-h-11"
        >
          {actionLabel}
        </Link>
      </div>
    </li>
  );
}
