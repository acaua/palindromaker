import BlueskyPostCard from "@/components/bluesky-post-card";
import type { SurfacePost } from "@/lib/bluesky-surface";

export default function BlueskyPostList({
  items,
  linkAuthor = true,
}: {
  items: readonly SurfacePost[];
  linkAuthor?: boolean;
}) {
  return (
    <ul className="list-none space-y-3 p-0">
      {items.map((item) => (
        <BlueskyPostCard key={item.post.uri} item={item} linkAuthor={linkAuthor} />
      ))}
    </ul>
  );
}
