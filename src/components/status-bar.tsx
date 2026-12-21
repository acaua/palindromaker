import type { RefObject } from "react";
import { ArrowUturnLeftIcon, MagnifyingGlassIcon } from "@heroicons/react/24/solid";

import MoreMenu from "@/components/more-menu";
import ShareMenu from "@/components/share-menu";
import { buttonClass, iconButtonClass } from "@/components/ui";
import WritingStatus from "@/components/writing-status";
import { useI18n } from "@/hooks/use-i18n";
import type { EditorFacts } from "@/lib/editor-facts";
import type { MessageKey } from "@/lib/i18n";

// the card's footer: what the text is now, undo, the word finder and
// Share; everything occasional is behind More. It is
// presentational — the editor state arrives as `facts` and the origin as a
// prop, so it can be tested without ProseMirror or a real location and the
// derivation lives in editor-facts.ts.

// how the last save or favorite ended; the status says it for a moment
export type SaveStatus =
  | "idle"
  | "saved"
  | "savedNoVersion"
  | "favorited"
  | "unfavorited"
  | "unavailable";

const saveMessages: Record<Exclude<SaveStatus, "idle">, MessageKey> = {
  saved: "save.savedStatus",
  savedNoVersion: "save.savedNoVersion",
  favorited: "save.favorited",
  unfavorited: "save.unfavorited",
  unavailable: "save.unavailable",
};

export default function StatusBar({
  facts,
  origin,
  finderOpen,
  onToggleFinder,
  triggerRef,
  onToggleFavorite,
  favorite,
  saveStatus,
  favoriteDisabled,
  historyOpen,
  onToggleHistory,
  historyTriggerRef,
  onShared,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}: {
  facts: EditorFacts;
  origin: string;
  finderOpen: boolean;
  onToggleFinder: () => void;
  triggerRef: RefObject<HTMLButtonElement | null>;
  onToggleFavorite: () => void;
  favorite: boolean;
  saveStatus: SaveStatus;
  favoriteDisabled: boolean;
  historyOpen: boolean;
  onToggleHistory: () => void;
  historyTriggerRef?: RefObject<HTMLButtonElement | null>;
  onShared: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 bg-gray-50/50 px-4 py-2.5 md:px-5">
      {/* takes the free space and wraps inside it: its length changes with
          every letter, and the controls must not jump while typing */}
      <WritingStatus
        facts={facts}
        notice={saveStatus === "idle" ? null : t(saveMessages[saveStatus])}
        className="min-w-0 flex-1"
      />
      {/* the shortcut should not be folklore; it refocuses the editor in
          editor.tsx. Session-scoped: the durable recovery is the history. */}
      <button
        type="button"
        disabled={!canUndo}
        aria-keyshortcuts="Control+Z Meta+Z"
        title={t("edit.undo")}
        onClick={onUndo}
        className={`${iconButtonClass} shrink-0`}
      >
        <ArrowUturnLeftIcon aria-hidden="true" className="h-4 w-4" />
        <span className="sr-only">{t("edit.undo")}</span>
      </button>
      {/* on phones these two take a row of their own, under the status, undo
          and the menu */}
      <div className="flex items-center gap-2 max-md:order-last max-md:w-full">
        <FindWordsTrigger ref={triggerRef} expanded={finderOpen} onToggle={onToggleFinder} />
        <ShareMenu facts={facts} origin={origin} onShared={onShared} />
      </div>
      <MoreMenu
        triggerRef={historyTriggerRef}
        canRedo={canRedo}
        onRedo={onRedo}
        favorite={favorite}
        favoriteDisabled={favoriteDisabled}
        onToggleFavorite={onToggleFavorite}
        historyOpen={historyOpen}
        onToggleHistory={onToggleHistory}
      />
    </div>
  );
}

const FindWordsTrigger = ({
  ref,
  expanded,
  onToggle,
}: {
  ref: RefObject<HTMLButtonElement | null>;
  expanded: boolean;
  onToggle: () => void;
}) => {
  const { t } = useI18n();
  return (
    <button
      type="button"
      ref={ref}
      aria-expanded={expanded}
      // the closed panel is unmounted, not hidden — so the attribute must
      // not point at a node that is not there
      aria-controls={expanded ? "word-finder-panel" : undefined}
      title={t("findWords")}
      onClick={onToggle}
      // at xl the finder is the permanent sidebar; this toggle is only for
      // the in-flow panel below that breakpoint
      className={`${buttonClass({ variant: "ghost", size: "sm" })} xl:hidden`}
    >
      <MagnifyingGlassIcon aria-hidden="true" className="h-4 w-4 text-gray-500" />
      {t("findWords")}
    </button>
  );
};
