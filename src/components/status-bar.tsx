import type { RefObject } from "react";
import { ArrowUturnLeftIcon, MagnifyingGlassIcon } from "@heroicons/react/24/solid";

import MoreMenu from "@/components/more-menu";
import ShareMenu from "@/components/share-menu";
import { buttonClass, iconButtonClass } from "@/components/ui";
import WritingStatus from "@/components/writing-status";
import { useI18n } from "@/hooks/use-i18n";
import type { EditorFacts } from "@/lib/editor-facts";
import type { MessageKey } from "@/lib/i18n";

// the row under the sheet: what the text is now, undo, the word finder and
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

// the way back to the palindrome this text was a moment ago
export interface RestoreOffer {
  // what Restore brings back, for its tooltip and screen readers
  message: string;
  failed: boolean;
  onRestore: () => void;
}

export default function StatusBar({
  facts,
  origin,
  finderOpen,
  onShowFinder,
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
  restore = null,
  shareLit = false,
}: {
  facts: EditorFacts;
  origin: string;
  finderOpen: boolean;
  onShowFinder: () => void;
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
  restore?: RestoreOffer | null;
  shareLit?: boolean;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1.5 pt-2.5 max-md:gap-x-0">
      {/* takes the free space and wraps inside it: its length changes with
          every letter, and the controls must not jump while typing. Where a
          narrow phone has no room beside it, Restore goes under the status. */}
      <div className="flex min-h-11 min-w-0 flex-1 flex-wrap items-center gap-x-2">
        <WritingStatus
          facts={facts}
          notice={saveStatus === "idle" ? null : t(saveMessages[saveStatus])}
          className="min-w-0"
        />
        {restore && (
          <button
            type="button"
            title={restore.message}
            onClick={restore.onRestore}
            className={`${buttonClass({ variant: "link", size: "sm" })} shrink-0 max-md:-mx-2 max-md:px-2`}
          >
            {t("history.restore")}
          </button>
        )}
        {/* always present, so a screen reader hears the offer arrive */}
        <span aria-live="polite" className="sr-only">
          {restore?.message}
        </span>
      </div>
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
      <div className="flex items-center gap-2 order-last max-md:w-full">
        {!finderOpen && (
          <button
            type="button"
            ref={triggerRef}
            title={t("findWords")}
            onClick={onShowFinder}
            className={`${buttonClass({ variant: "link", size: "sm" })} max-md:-ml-3`}
          >
            <MagnifyingGlassIcon aria-hidden="true" className="h-4 w-4" />
            {t("findWords")}
          </button>
        )}
        <div className="ml-auto">
          <ShareMenu facts={facts} origin={origin} onShared={onShared} lit={shareLit} />
        </div>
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
      {restore?.failed && (
        <p role="alert" className="order-last w-full text-sm text-amber-900">
          {t("history.restoreFailed")}
        </p>
      )}
    </div>
  );
}
