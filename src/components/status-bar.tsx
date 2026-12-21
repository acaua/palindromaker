import type { RefObject } from "react";
import {
  ArrowUturnLeftIcon,
  ArrowUturnRightIcon,
  MagnifyingGlassIcon,
  StarIcon,
} from "@heroicons/react/24/solid";
import { ClockIcon } from "@heroicons/react/24/outline";
import { StarIcon as StarIconOutline } from "@heroicons/react/24/outline";

import { CopyStatus } from "@/components/copy-button";
import PalindromeStatus from "@/components/palindrome-status";
import ShareMenu from "@/components/share-menu";
import { buttonClass, iconButtonClass } from "@/components/ui";
import type { EditorFacts } from "@/lib/editor-facts";
import { useI18n } from "@/hooks/use-i18n";

// the card's footer: what the text is now, and the three controls. It is
// presentational — the editor state arrives as `facts` and the origin as a
// prop, so it can be tested without ProseMirror or a real location and the
// derivation lives in editor-facts.ts.
// how the last save ended; the button shows the success, the live region says
// the whole sentence
export type SaveStatus =
  | "idle"
  | "saved"
  | "savedNoVersion"
  | "already"
  | "removed"
  | "unavailable";

export default function StatusBar({
  facts,
  origin,
  onToggleMirror,
  finderOpen,
  onToggleFinder,
  triggerRef,
  onSave,
  saved,
  saveStatus,
  saveDisabled,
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
  onToggleMirror: () => void;
  finderOpen: boolean;
  onToggleFinder: () => void;
  triggerRef: RefObject<HTMLButtonElement | null>;
  onSave: () => void;
  saved: boolean;
  saveStatus: SaveStatus;
  saveDisabled: boolean;
  historyOpen: boolean;
  onToggleHistory: () => void;
  historyTriggerRef?: RefObject<HTMLButtonElement | null>;
  onShared: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-start gap-x-2 gap-y-2 border-t border-gray-100 bg-gray-50/50 px-4 py-2.5 md:justify-between md:gap-x-4 md:px-5">
      <PalindromeStatus
        hasLetters={facts.hasLetters}
        isPalindrome={facts.isPalindrome}
        className="max-md:order-1"
      />
      {/* on phones the wrapper dissolves so the controls reflow into three
          tidy rows (status+time, mirror+save, share+find words) instead of
          four; from md up it stays one inline cluster */}
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 max-md:contents">
        <MirrorSwitch enabled={facts.mirrorEnabled} onToggle={onToggleMirror} />
        <span aria-hidden="true" className="h-4 w-px bg-gray-200 max-md:hidden" />
        <SaveButton status={saveStatus} saved={saved} disabled={saveDisabled} onSave={onSave} />
        {/* the time controls wrap as one unit, so Undo/Redo can never split */}
        <span className="inline-flex shrink-0 items-center gap-0.5 max-md:order-2">
          <UndoRedoButton kind="undo" enabled={canUndo} onClick={onUndo} />
          <UndoRedoButton kind="redo" enabled={canRedo} onClick={onRedo} />
          <span aria-hidden="true" className="mx-1 hidden h-4 w-px bg-gray-200 md:block" />
          <HistoryButton
            open={historyOpen}
            onToggle={onToggleHistory}
            triggerRef={historyTriggerRef}
          />
        </span>
        <ShareMenu facts={facts} origin={origin} onShared={onShared} className="max-md:order-5" />
        <span aria-hidden="true" className="h-4 w-px bg-gray-200 max-md:hidden xl:hidden" />
        <FindWordsTrigger ref={triggerRef} expanded={finderOpen} onToggle={onToggleFinder} />
      </div>
    </div>
  );
}

// Undo and redo are session-scoped: the durable recovery after a reload is the
// clock's timeline. The buttons exist so the keyboard shortcut is not
// folklore; they refocus the editor in `editor.tsx`.
const UndoRedoButton = ({
  kind,
  enabled,
  onClick,
}: {
  kind: "undo" | "redo";
  enabled: boolean;
  onClick: () => void;
}) => {
  const { t } = useI18n();
  const label = kind === "undo" ? t("edit.undo") : t("edit.redo");
  const Icon = kind === "undo" ? ArrowUturnLeftIcon : ArrowUturnRightIcon;
  return (
    <button
      type="button"
      disabled={!enabled}
      aria-keyshortcuts={kind === "undo" ? "Control+Z Meta+Z" : "Control+Shift+Z Meta+Shift+Z"}
      title={label}
      onClick={onClick}
      className={iconButtonClass}
    >
      <Icon aria-hidden="true" className="h-4 w-4" />
      <span className="sr-only">{label}</span>
    </button>
  );
};

const SaveButton = ({
  status,
  saved,
  disabled,
  onSave,
}: {
  status: SaveStatus;
  saved: boolean;
  disabled: boolean;
  onSave: () => void;
}) => {
  const { t } = useI18n();
  const isSaved =
    saved || status === "saved" || status === "savedNoVersion" || status === "already";
  const message =
    status === "saved"
      ? t("save.savedStatus")
      : status === "savedNoVersion"
        ? t("save.savedNoVersion")
        : status === "already"
          ? t("save.already")
          : status === "removed"
            ? t("save.removed")
            : status === "unavailable"
              ? t("save.unavailable")
              : null;
  return (
    <>
      <button
        type="button"
        disabled={disabled}
        aria-pressed={isSaved}
        title={isSaved ? t("save.removeTitle") : t("save.title")}
        onClick={onSave}
        className={`${buttonClass({ variant: "ghost", size: "sm" })} max-md:order-4`}
      >
        {isSaved ? (
          <StarIcon aria-hidden="true" className="h-4 w-4 text-amber-500" />
        ) : (
          <StarIconOutline aria-hidden="true" className="h-4 w-4 text-gray-500" />
        )}
        {isSaved ? t("save.saved") : t("save.label")}
      </button>
      {message && <CopyStatus label={message} />}
    </>
  );
};

const HistoryButton = ({
  open,
  onToggle,
  triggerRef,
}: {
  open: boolean;
  onToggle: () => void;
  triggerRef?: RefObject<HTMLButtonElement | null>;
}) => {
  const { t } = useI18n();
  return (
    <button
      type="button"
      ref={triggerRef}
      aria-expanded={open}
      aria-controls={open ? "history-panel" : undefined}
      title={t("history.open")}
      onClick={onToggle}
      className={iconButtonClass}
    >
      <ClockIcon aria-hidden="true" className="h-4 w-4" />
      <span className="sr-only">{t("history.open")}</span>
    </button>
  );
};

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
      className={`${buttonClass({ variant: "ghost", size: "sm" })} max-md:order-6 xl:hidden`}
    >
      <MagnifyingGlassIcon aria-hidden="true" className="h-4 w-4 text-gray-500" />
      {t("findWords")}
    </button>
  );
};

const MirrorSwitch = ({ enabled, onToggle }: { enabled: boolean; onToggle: () => void }) => {
  const { t } = useI18n();
  return (
    <button
      type="button"
      aria-pressed={enabled}
      // the extension remembers the new state across reloads
      onClick={onToggle}
      // keep the editor focus (and caret) when toggling
      onMouseDown={(event) => event.preventDefault()}
      title={enabled ? t("mirror.on") : t("mirror.off")}
      className="flex cursor-pointer items-center gap-2 max-md:order-3 max-md:min-h-11"
    >
      <span
        aria-hidden="true"
        className={`flex h-6 w-11 items-center rounded-full p-0.5 shadow-inner transition-colors ${
          enabled ? "bg-violet-600" : "bg-gray-200"
        }`}
      >
        <span
          className={`h-5 w-5 rounded-full bg-white shadow transition ${enabled ? "ml-auto" : ""}`}
        />
      </span>
      <span className="text-sm font-medium text-gray-700">{t("mirror.editing")}</span>
    </button>
  );
};
