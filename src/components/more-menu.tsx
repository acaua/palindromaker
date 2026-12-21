import type { RefObject } from "react";
import { ArrowUturnRightIcon, EllipsisHorizontalIcon, StarIcon } from "@heroicons/react/24/solid";
import { ClockIcon, StarIcon as StarIconOutline } from "@heroicons/react/24/outline";

import MenuAction, { menuPanelClass } from "@/components/menu-action";
import { iconButtonClass } from "@/components/ui";
import { useAnchoredPanel } from "@/hooks/use-anchored-panel";
import { useDisclosure } from "@/hooks/use-disclosure";
import { useI18n } from "@/hooks/use-i18n";

// What a writer needs now and then, out of the way of what they need on every
// line: redo, the favorite mark and the version history.
export default function MoreMenu({
  triggerRef: externalRef,
  canRedo,
  onRedo,
  favorite,
  favoriteDisabled,
  onToggleFavorite,
  historyOpen,
  onToggleHistory,
  className = "",
}: {
  // the history drawer gives focus back here when it closes
  triggerRef?: RefObject<HTMLButtonElement | null>;
  canRedo: boolean;
  onRedo: () => void;
  favorite: boolean;
  favoriteDisabled: boolean;
  onToggleFavorite: () => void;
  historyOpen: boolean;
  onToggleHistory: () => void;
  className?: string;
}) {
  const { t } = useI18n();
  const { open, toggle, close, triggerRef, panelRef, panelId } = useDisclosure(externalRef);
  useAnchoredPanel(open, triggerRef, panelRef);

  return (
    <>
      <button
        type="button"
        ref={triggerRef}
        aria-expanded={open}
        aria-controls={panelId}
        title={t("menu.more")}
        onClick={toggle}
        className={`${iconButtonClass} shrink-0 ${className}`}
      >
        <EllipsisHorizontalIcon aria-hidden="true" className="h-5 w-5" />
        <span className="sr-only">{t("menu.more")}</span>
      </button>
      <div
        id={panelId}
        ref={panelRef}
        hidden={!open}
        style={{ position: "fixed", visibility: "hidden" }}
        className={menuPanelClass}
      >
        <MenuAction
          icon={<ArrowUturnRightIcon className="h-4 w-4" />}
          disabled={!canRedo}
          shortcuts="Control+Shift+Z Meta+Shift+Z"
          title={t("edit.redo")}
          onClick={() => {
            // redo hands the focus to the editor itself
            close();
            onRedo();
          }}
        >
          {t("edit.redo")}
        </MenuAction>
        <MenuAction
          icon={
            favorite ? (
              <StarIcon className="h-4 w-4 text-amber-500" />
            ) : (
              <StarIconOutline className="h-4 w-4" />
            )
          }
          disabled={favoriteDisabled}
          title={t(favorite ? "save.unfavorite" : "save.favorite")}
          onClick={() => {
            close(true);
            onToggleFavorite();
          }}
        >
          {t(favorite ? "save.unfavorite" : "save.favorite")}
        </MenuAction>
        <MenuAction
          icon={<ClockIcon className="h-4 w-4" />}
          pressed={historyOpen}
          title={t("history.title")}
          onClick={() => {
            close(true);
            onToggleHistory();
          }}
        >
          {t("history.open")}
        </MenuAction>
      </div>
    </>
  );
}
