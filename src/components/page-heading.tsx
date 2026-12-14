import type { ReactNode, Ref } from "react";

// the one page heading: the router focuses `main h1` on navigation, so the
// tabIndex and outline-none are part of the pattern. A page that needs to
// restore focus to it after an action can pass a ref.
export default function PageHeading({
  children,
  headingRef,
}: {
  children: ReactNode;
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  return (
    <h1
      ref={headingRef}
      tabIndex={-1}
      className="text-2xl font-bold tracking-tight text-gray-900 outline-none md:text-3xl"
    >
      {children}
    </h1>
  );
}
