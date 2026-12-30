import { useMemo } from "react";
import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { EllipsisHorizontalIcon, StarIcon } from "@heroicons/react/24/solid";
import {
  ArrowTopRightOnSquareIcon,
  BookOpenIcon,
  StarIcon as StarIconOutline,
  TrashIcon,
} from "@heroicons/react/24/outline";

import InkedText from "@/components/inked-text";
import MenuAction, { menuPanelClass, menuRowClass } from "@/components/menu-action";
import {
  cardClass,
  cardLinkClass,
  cardMetaClass,
  cardTextClass,
  iconButtonClass,
} from "@/components/ui";
import { useAnchoredPanel } from "@/hooks/use-anchored-panel";
import { useDisclosure } from "@/hooks/use-disclosure";
import { useI18n } from "@/hooks/use-i18n";
import type { DocumentMeta } from "@/lib/documents";
import { formatCount, interpolate } from "@/lib/i18n";
import { inkedPreview } from "@/lib/inked-text";
import { letterCountOf } from "@/lib/letters";
import { formatRelativeTime } from "@/lib/relative-time";

// One document in the library. Its text leads and the whole card opens it; the
// star stays in reach and the rarer actions are behind ⋯.
export default function DocumentCard({
  meta,
  onToggleStar,
  onRead,
  onDelete,
  children,
}: {
  meta: DocumentMeta;
  onToggleStar: () => void;
  onRead: () => void;
  // gets the ⋯ button, which takes the focus back if the delete is cancelled
  onDelete: (trigger: HTMLButtonElement | null) => void;
  // a warning about this document
  children?: ReactNode;
}) {
  const { lang, t } = useI18n();
  const { open, toggle, close, triggerRef, panelRef, panelId } = useDisclosure();
  useAnchoredPanel(open, triggerRef, panelRef);
  const { preview, isPalindrome, letterCount } = meta;
  const { runs, left } = useMemo(
    () => inkedPreview({ preview, isPalindrome, letterCount }),
    [preview, isPalindrome, letterCount],
  );

  const name = meta.title ?? (preview || t("editor.untitled"));
  const about = (key: Parameters<typeof t>[0]) => interpolate(t(key), { title: name });
  const counted = (count: number, one: Parameters<typeof t>[0], many: Parameters<typeof t>[0]) =>
    interpolate(t(count === 1 ? one : many), { count: formatCount(lang, count) });
  const status =
    letterCount === 0
      ? t("status.noLetters")
      : left === null
        ? t("status.unfinished")
        : counted(left, "status.leftOne", "status.leftMany");
  const starLabel = about(meta.starred ? "saved.unstarDoc" : "saved.starDoc");
  const text = <InkedText runs={runs} />;

  return (
    <li className={`relative px-5 pt-4 pb-2 ${cardClass}`}>
      {meta.title === null ? (
        <Link
          to="/d/$id"
          params={{ id: meta.id }}
          className={`line-clamp-3 ${cardTextClass} ${cardLinkClass}`}
        >
          {preview === "" ? name : text}
        </Link>
      ) : (
        <>
          <Link
            to="/d/$id"
            params={{ id: meta.id }}
            className={`line-clamp-2 text-sm font-semibold break-words text-main ${cardLinkClass}`}
          >
            {meta.title}
          </Link>
          {preview !== "" && <p className={`mt-0.5 line-clamp-3 ${cardTextClass}`}>{text}</p>}
        </>
      )}
      <div className={`mt-1 ${cardMetaClass}`}>
        <p className="flex min-w-0 flex-1 flex-wrap gap-x-3 py-1">
          <span>{formatRelativeTime(meta.updatedAt, lang)}</span>
          {/* the center block says it to the eye, unless the text is cut */}
          {isPalindrome ? (
            <span className={letterCountOf(preview) < letterCount ? undefined : "sr-only"}>
              {t("status.palindrome")}
            </span>
          ) : (
            <span>{status}</span>
          )}
          {meta.versionCount > 0 && (
            <span>{counted(meta.versionCount, "saved.versionsOne", "saved.versionsMany")}</span>
          )}
        </p>
        <div className="relative -mr-2 flex shrink-0">
          <button
            type="button"
            aria-label={starLabel}
            title={starLabel}
            onClick={onToggleStar}
            className={iconButtonClass}
          >
            {meta.starred ? (
              <StarIcon aria-hidden="true" className="h-5 w-5 text-main" />
            ) : (
              <StarIconOutline aria-hidden="true" className="h-5 w-5" />
            )}
          </button>
          <button
            type="button"
            ref={triggerRef}
            aria-expanded={open}
            aria-controls={panelId}
            aria-label={about("saved.moreDoc")}
            title={t("menu.more")}
            onClick={toggle}
            className={iconButtonClass}
          >
            <EllipsisHorizontalIcon aria-hidden="true" className="h-5 w-5" />
          </button>
          <div
            id={panelId}
            ref={panelRef}
            hidden={!open}
            style={{ position: "fixed", visibility: "hidden" }}
            className={menuPanelClass}
          >
            {letterCount > 0 && (
              <MenuAction
                icon={<BookOpenIcon className="h-4 w-4" />}
                label={about("saved.readDoc")}
                title={about("saved.readDoc")}
                onClick={onRead}
              >
                {t("saved.read")}
              </MenuAction>
            )}
            <a
              href={`/d/${meta.id}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={about("saved.openWindowDoc")}
              title={about("saved.openWindowDoc")}
              onClick={() => close(true)}
              className={menuRowClass()}
            >
              <ArrowTopRightOnSquareIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
              {t("saved.newWindow")}
            </a>
            <MenuAction
              icon={<TrashIcon className="h-4 w-4" />}
              tone="danger"
              label={about("saved.deleteDoc")}
              title={about("saved.deleteDoc")}
              onClick={() => {
                close(true);
                onDelete(triggerRef.current);
              }}
            >
              {t("saved.delete")}
            </MenuAction>
          </div>
        </div>
      </div>
      {children}
    </li>
  );
}
