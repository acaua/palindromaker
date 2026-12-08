import type { RefObject } from "react";
import { MagnifyingGlassIcon } from "@heroicons/react/24/solid";

import { buttonClass, dockedRailClass } from "@/components/ui";
import { useI18n } from "@/hooks/use-i18n";

// The editor's closed-state rail. It occupies the exact box the finder docks
// into, so opening the finder replaces the invitation instead of moving the
// editor. Below xl the finder is in flow and this rail does not exist.
export default function FinderRail({
  onOpen,
  buttonRef,
}: {
  onOpen: () => void;
  // the page tracks the rail as the focus-return target when this CTA opens it
  buttonRef: RefObject<HTMLButtonElement | null>;
}) {
  const { t } = useI18n();

  return (
    <aside
      id="finder-rail"
      aria-labelledby="finder-rail-title"
      className={`hidden min-h-[22rem] flex-col items-center justify-center rounded-2xl bg-white p-6 text-center shadow-2xl ring-1 ring-gray-200/60 xl:flex ${dockedRailClass}`}
    >
      <span
        aria-hidden="true"
        className="flex h-11 w-11 items-center justify-center rounded-full bg-violet-50 text-violet-700"
      >
        <MagnifyingGlassIcon className="h-5 w-5" />
      </span>
      <h2 id="finder-rail-title" className="mt-3 font-semibold text-gray-900">
        {t("findWords")}
      </h2>
      <p className="mt-1 max-w-[18rem] text-sm leading-6 text-gray-600">{t("finder.railHint")}</p>
      <button ref={buttonRef} type="button" onClick={onOpen} className={`mt-4 ${buttonClass()}`}>
        {t("finder.open")}
      </button>
    </aside>
  );
}
