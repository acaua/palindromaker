import BlueskyPostCard from "@/components/bluesky-post-card";
import type { SurfacePost } from "@/lib/bluesky-surface";

export default function BlueskyPostList({
  items,
  showPalindromes = false,
  linkAuthor = true,
}: {
  items: readonly SurfacePost[];
  showPalindromes?: boolean;
  linkAuthor?: boolean;
}) {
  return (
    <ul className="grid list-none gap-3 p-0 sm:grid-cols-2">
      {items.map((item) => (
        <BlueskyPostCard
          key={item.post.uri}
          item={item}
          showPalindrome={showPalindromes}
          linkAuthor={linkAuthor}
        />
      ))}
    </ul>
  );
}
