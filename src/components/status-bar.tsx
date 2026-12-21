import { lazy, Suspense, useId, useLayoutEffect, useState } from "react";
import type { ReactNode, RefObject } from "react";
import {
  ArrowUturnLeftIcon,
  ArrowUturnRightIcon,
  ChevronDownIcon,
  ClipboardDocumentIcon,
  LinkIcon,
  MagnifyingGlassIcon,
  PhotoIcon,
  StarIcon,
} from "@heroicons/react/24/solid";
import { ClockIcon } from "@heroicons/react/24/outline";
import { StarIcon as StarIconOutline } from "@heroicons/react/24/outline";

import { CopyStatus } from "@/components/copy-button";
import PalindromeStatus from "@/components/palindrome-status";
import { buttonClass, iconButtonClass } from "@/components/ui";
import { planBlueskyShare } from "@/lib/bluesky-share";
import type { EditorFacts } from "@/lib/editor-facts";
import { buildShareUrl } from "@/lib/share-link";
import { countEvent } from "@/lib/goatcounter";
import { useI18n } from "@/hooks/use-i18n";
import { useCopyFeedback } from "@/hooks/use-copy-feedback";
import { useDisclosure } from "@/hooks/use-disclosure";

// the card dialog is behind the Share menu; lazy-load it so the QR encoder
// and the canvas painter stay out of the editor's first chunk
const ShareCardDialog = lazy(() => import("@/components/share-card-dialog"));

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
        <ShareMenu facts={facts} origin={origin} onShared={onShared} />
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

// the Bluesky butterfly (simple-icons), decorative beside the label
const BlueskyIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M5.202 2.857C7.954 4.922 10.913 9.11 12 11.358c1.087-2.247 4.046-6.436 6.798-8.501C20.783 1.366 24 .213 24 3.883c0 .732-.42 6.156-.667 7.037-.856 3.061-3.978 3.842-6.755 3.37 4.854.826 6.089 3.562 3.422 6.299-5.065 5.196-7.28-1.304-7.847-2.97-.104-.305-.152-.448-.153-.327 0-.121-.05.022-.153.327-.568 1.666-2.782 8.166-7.847 2.97-2.667-2.737-1.432-5.473 3.422-6.3-2.777.473-5.899-.308-6.755-3.369C.42 10.04 0 4.615 0 3.883c0-3.67 3.217-2.517 5.202-1.026" />
  </svg>
);

// one row inside the share menu
const MenuAction = ({
  icon,
  onClick,
  disabled = false,
  title,
  children,
}: {
  icon: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  title: string;
  children: string;
}) => (
  <button
    type="button"
    disabled={disabled}
    title={title}
    onClick={onClick}
    className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium max-md:min-h-11 ${
      disabled
        ? "cursor-not-allowed text-gray-400"
        : "cursor-pointer text-gray-700 hover:bg-gray-50"
    }`}
  >
    <span aria-hidden="true" className="flex h-4 w-4 shrink-0 items-center justify-center">
      {icon}
    </span>
    {children}
  </button>
);

// The Share control: one disclosure that copies the text, copies the /p
// link, or opens Bluesky's composer. It is position:fixed so the card's
// overflow-hidden cannot clip it; it follows the trigger on scroll and
// flips below when there is no room above.
const ShareMenu = ({
  facts,
  origin,
  onShared,
}: {
  facts: EditorFacts;
  origin: string;
  onShared: () => void;
}) => {
  const { t } = useI18n();
  const { copied, failed, copy } = useCopyFeedback();
  const { open, toggle, close, triggerRef, panelRef, panelId } = useDisclosure();
  const reasonId = useId();
  const { raw, shareable, overLimit, hasLetters } = facts;
  const [imageOpen, setImageOpen] = useState(false);
  // built here, not in the facts: it needs a grapheme count, and the post is
  // only worth planning once the text is shareable. The origin arrives as a
  // prop so the component stays free of the location global.
  const blueskyUrl = shareable ? (planBlueskyShare(raw, origin)?.composeUrl ?? null) : null;

  // Place the fixed panel above the trigger, or below when it would not fit,
  // and keep it anchored on scroll. Written straight to the node: the
  // position is layout, not state.
  useLayoutEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    const trigger = triggerRef.current;
    if (!panel || !trigger) return;
    const place = () => {
      const rect = trigger.getBoundingClientRect();
      const margin = 8;
      panel.style.right = `${Math.max(margin, window.innerWidth - rect.right)}px`;
      const fitsAbove = rect.top >= panel.getBoundingClientRect().height + margin;
      if (fitsAbove) {
        panel.style.bottom = `${window.innerHeight - rect.top + margin}px`;
        panel.style.top = "";
      } else {
        panel.style.top = `${rect.bottom + margin}px`;
        panel.style.bottom = "";
      }
      panel.style.visibility = "visible";
    };
    place();
    window.addEventListener("resize", place);
    document.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      document.removeEventListener("scroll", place, true);
    };
  }, [open, panelRef, triggerRef]);

  const triggerTitle = shareable
    ? t("share.title")
    : !hasLetters
      ? t("share.empty")
      : overLimit
        ? t("share.tooLong")
        : t("share.disabled");
  // when the menu is open, shareable is true, so a missing URL means too long
  const postDisabled = blueskyUrl === null;
  const triggerLabel = failed
    ? t("share.copyFailed")
    : copied
      ? t("share.copied")
      : t("share.label");

  return (
    <>
      <button
        type="button"
        ref={triggerRef}
        aria-expanded={open}
        aria-controls={panelId}
        // a disabled button cannot take focus, so the reason must be in the
        // accessibility tree as a description, not only a hover title
        aria-describedby={shareable ? undefined : reasonId}
        disabled={!shareable}
        title={triggerTitle}
        onClick={toggle}
        className={`${buttonClass({ variant: "ghost", size: "sm" })} max-md:order-5`}
      >
        <LinkIcon aria-hidden="true" className="h-4 w-4 text-gray-500" />
        {triggerLabel}
        <ChevronDownIcon aria-hidden="true" className="h-3 w-3 text-gray-400" />
      </button>
      {/* the status badge above already says why sharing is unavailable;
          keep the full reason as the button's accessible description so it
          never adds a stray line to the toolbar or shifts the layout */}
      {!shareable && (
        <span id={reasonId} className="sr-only">
          {triggerTitle}
        </span>
      )}
      {(copied || failed) && <CopyStatus label={triggerLabel} />}
      <div
        id={panelId}
        ref={panelRef}
        hidden={!open}
        style={{ position: "fixed", visibility: "hidden" }}
        className="z-30 w-48 max-w-[calc(100vw-1rem)] overflow-hidden rounded-xl border border-gray-100 bg-white py-1 shadow-[0_10px_30px_-10px_rgba(0,0,0,0.3)]"
      >
        <MenuAction
          icon={<ClipboardDocumentIcon className="h-4 w-4 text-gray-500" />}
          onClick={() => {
            close(true);
            onShared();
            countEvent("share-text");
            copy(raw);
          }}
          title={t("share.copyText")}
        >
          {t("share.copyText")}
        </MenuAction>
        <MenuAction
          icon={<LinkIcon className="h-4 w-4 text-gray-500" />}
          onClick={() => {
            close(true);
            onShared();
            countEvent("share-link");
            copy(buildShareUrl(raw, origin));
          }}
          title={t("share.copyLink")}
        >
          {t("share.copyLink")}
        </MenuAction>
        <MenuAction
          icon={<PhotoIcon className="h-4 w-4 text-gray-500" />}
          onClick={() => {
            close(true);
            onShared();
            countEvent("share-image");
            setImageOpen(true);
          }}
          title={t("share.image")}
        >
          {t("share.image")}
        </MenuAction>
        <MenuAction
          icon={<BlueskyIcon className={`h-4 w-4 ${blueskyUrl ? "text-[#0285FF]" : ""}`} />}
          onClick={() => {
            close(true);
            onShared();
            if (blueskyUrl) {
              countEvent("share-bluesky");
              window.open(blueskyUrl, "_blank", "noopener,noreferrer");
            }
          }}
          disabled={postDisabled}
          title={postDisabled ? t("bluesky.tooLong") : t("bluesky.title")}
        >
          {t("bluesky.label")}
        </MenuAction>
        {postDisabled && (
          <p className="px-3 pb-2 text-xs leading-4 text-gray-500">{t("bluesky.tooLong")}</p>
        )}
      </div>

      {imageOpen && (
        <Suspense fallback={null}>
          <ShareCardDialog
            text={raw}
            origin={origin}
            onClose={() => {
              setImageOpen(false);
              triggerRef.current?.focus();
            }}
          />
        </Suspense>
      )}
    </>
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
