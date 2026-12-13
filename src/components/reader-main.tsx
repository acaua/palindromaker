import type { ReactNode, Ref } from "react";

// the shared page surface for the reader and Explore
export default function ReaderMain({
  children,
  mainRef,
}: {
  children: ReactNode;
  mainRef?: Ref<HTMLElement>;
}) {
  return (
    <main ref={mainRef} className="flex flex-1 flex-col bg-paper px-5 py-5 md:py-8">
      {children}
    </main>
  );
}
