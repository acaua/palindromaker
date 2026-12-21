import { lazy, Suspense, useId, useState } from "react";
import {
  ChevronDownIcon,
  ClipboardDocumentIcon,
  LinkIcon,
  PhotoIcon,
} from "@heroicons/react/24/solid";

import { CopyStatus } from "@/components/copy-button";
import MenuAction, { menuPanelClass } from "@/components/menu-action";
import { buttonClass } from "@/components/ui";
import type { ButtonVariant } from "@/components/ui";
import { useAnchoredPanel } from "@/hooks/use-anchored-panel";
import { useCopyFeedback } from "@/hooks/use-copy-feedback";
import { useDisclosure } from "@/hooks/use-disclosure";
import { useI18n } from "@/hooks/use-i18n";
import { planBlueskyShare } from "@/lib/bluesky-share";
import type { EditorFacts } from "@/lib/editor-facts";
import { countEvent } from "@/lib/goatcounter";
import { buildShareUrl } from "@/lib/share-link";

// the card dialog is behind the Share menu; lazy-load it so the QR encoder
// and the canvas painter stay out of the editor's first chunk
const ShareCardDialog = lazy(() => import("@/components/share-card-dialog"));

// the Bluesky butterfly (simple-icons), decorative beside the label
const BlueskyIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M5.202 2.857C7.954 4.922 10.913 9.11 12 11.358c1.087-2.247 4.046-6.436 6.798-8.501C20.783 1.366 24 .213 24 3.883c0 .732-.42 6.156-.667 7.037-.856 3.061-3.978 3.842-6.755 3.37 4.854.826 6.089 3.562 3.422 6.299-5.065 5.196-7.28-1.304-7.847-2.97-.104-.305-.152-.448-.153-.327 0-.121-.05.022-.153.327-.568 1.666-2.782 8.166-7.847 2.97-2.667-2.737-1.432-5.473 3.422-6.3-2.777.473-5.899-.308-6.755-3.369C.42 10.04 0 4.615 0 3.883c0-3.67 3.217-2.517 5.202-1.026" />
  </svg>
);

// The Share control, in the card's footer and in a completed challenge's
// banner: one disclosure that copies the text, copies the /p
// link, or opens Bluesky's composer.
export default function ShareMenu({
  facts,
  origin,
  onShared,
  label,
  variant = "ghost",
  className = "",
}: {
  facts: EditorFacts;
  origin: string;
  onShared: () => void;
  // the resting label; the copy feedback still replaces it for a moment
  label?: string;
  variant?: ButtonVariant;
  className?: string;
}) {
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

  useAnchoredPanel(open, triggerRef, panelRef);

  const triggerTitle = shareable
    ? t("share.title")
    : !hasLetters
      ? t("share.empty")
      : overLimit
        ? t("share.tooLong")
        : t("share.disabled");
  // when the menu is open, shareable is true, so a missing URL means too long
  const postDisabled = blueskyUrl === null;
  // the filled button needs its icons in the label's own colour
  const iconTone = variant === "primary" ? "" : "text-gray-500";
  const triggerLabel = failed
    ? t("share.copyFailed")
    : copied
      ? t("share.copied")
      : (label ?? t("share.label"));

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
        className={`${buttonClass({ variant, size: "sm" })} ${className}`}
      >
        <LinkIcon aria-hidden="true" className={`h-4 w-4 ${iconTone}`} />
        {triggerLabel}
        <ChevronDownIcon
          aria-hidden="true"
          className={`h-3 w-3 ${variant === "primary" ? "" : "text-gray-400"}`}
        />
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
        className={menuPanelClass}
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
}
