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
      className={`hidden flex-col border-l border-gray-200/70 pl-6 pr-2 pt-2 xl:bottom-12 xl:flex ${dockedRailClass}`}
    >
      <div className="flex items-center gap-2 text-violet-700">
        <MagnifyingGlassIcon aria-hidden="true" className="h-4 w-4" />
        <h2 id="finder-rail-title" className="text-sm font-semibold">
          {t("findWords")}
        </h2>
      </div>
      <p className="mt-2 max-w-[18rem] text-sm leading-6 text-gray-600">{t("finder.railHint")}</p>
      <button
        ref={buttonRef}
        type="button"
        onClick={onOpen}
        className={`mt-3 self-start ${buttonClass({ variant: "secondary", size: "sm" })}`}
      >
        {t("finder.open")}
      </button>
    </aside>
  );
}
