import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import { HeartIcon } from "@heroicons/react/24/solid";

import InkedText from "@/components/inked-text";
import {
  cardClass,
  cardLinkClass,
  cardMetaClass,
  cardTextClass,
  eyebrowClass,
} from "@/components/ui";
import { useI18n } from "@/hooks/use-i18n";
import { formatCount } from "@/lib/i18n";
import { inkedText } from "@/lib/inked-text";
import { postHash } from "@/lib/bluesky-post";
import type { SurfacePost } from "@/lib/bluesky-surface";
import { formatRelativeTime } from "@/lib/relative-time";

// A post by the palindrome in it. The card opens the reader, which shows the
// original post first, so the rest of what the author wrote is one tap away.
// With a title it stands on its own; otherwise it is an item of a list.
export default function BlueskyPostCard({
  item: { post, view },
  linkAuthor = true,
  title,
}: {
  item: SurfacePost;
  linkAuthor?: boolean;
  title?: { id: string; text: string };
}) {
  const { lang, t } = useI18n();
  const runs = useMemo(() => inkedText(view.palindrome ?? ""), [view.palindrome]);
  const relative = formatRelativeTime(post.createdAt, lang);
  const Card = title ? "section" : "li";

  return (
    <Card aria-labelledby={title?.id} className={`relative px-5 pt-4 pb-2 ${cardClass}`}>
      {title && (
        <h2 id={title.id} className={`mb-0.5 ${eyebrowClass} text-second`}>
          {title.text}
        </h2>
      )}
      <Link
        to="/p"
        hash={postHash(post.uri)}
        className={`line-clamp-4 ${cardTextClass} ${cardLinkClass}`}
      >
        <InkedText runs={runs} />
      </Link>
      <div className={`mt-1 ${cardMetaClass}`}>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2">
          {linkAuthor && (
            <Link
              to="/explore"
              search={{ account: post.author.did }}
              className="relative flex max-w-full items-center hover:text-second hover:underline max-md:min-h-11"
            >
              <span className="truncate">@{post.author.handle}</span>
            </Link>
          )}
          {relative && (
            <time dateTime={post.createdAt} className="shrink-0">
              {relative}
            </time>
          )}
        </div>
        {post.likeCount > 0 && (
          <span className="inline-flex shrink-0 items-center gap-1">
            <HeartIcon aria-hidden="true" className="h-4 w-4" />
            <span className="sr-only">{t("post.likes")}: </span>
            {formatCount(lang, post.likeCount)}
          </span>
        )}
      </div>
    </Card>
  );
}
