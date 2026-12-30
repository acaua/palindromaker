const SKELETON_KEYS = ["a", "b", "c", "d"];

export const skeletonClass = "h-28 animate-pulse rounded-sheet bg-white/70";

export default function PostSkeletons({ label }: { label: string }) {
  return (
    <>
      <span role="status" className="sr-only">
        {label}
      </span>
      <ul aria-hidden="true" className="list-none space-y-3 p-0">
        {SKELETON_KEYS.map((key) => (
          <li key={key} className={skeletonClass} />
        ))}
      </ul>
    </>
  );
}
