import { Link, useRouterState } from "@tanstack/react-router";
import { Bars3Icon, XMarkIcon } from "@heroicons/react/24/outline";

import LanguageSwitcher from "@/components/language-switcher";
import { useDisclosure } from "@/hooks/use-disclosure";
import { useI18n } from "@/hooks/use-i18n";
import { useLiveDocumentId } from "@/hooks/use-live-document-id";
import { documentIdFromPathname } from "@/lib/document-route";
import { feedbackHref } from "@/lib/feedback";
import { NAV_ENTRIES } from "@/lib/navigation";
import type { NavEntry } from "@/lib/navigation";

const desktopLinkClass = (active: boolean) =>
  `whitespace-nowrap text-[13px] xl:text-sm ${active ? "font-semibold text-violet-700" : "font-medium text-gray-600 transition hover:text-gray-900"}`;

const panelLinkClass = (active: boolean) =>
  `rounded-lg px-3 py-2.5 text-sm max-md:min-h-11 ${active ? "bg-violet-50 font-semibold text-violet-700" : "font-medium text-gray-700 transition hover:bg-gray-50"}`;

// On an open document the brand is the document itself, so the editor is not
// remounted and its undo history and caret survive. Off the editor it opens
// the Library (the root starts a brand-new palindrome, which the logo must not
// do by accident). The page's visible name lives in the header, not in a
// heading, so each page carries its own h1
const BrandContent = ({ compact = false }: { compact?: boolean }) => (
  <>
    <span
      aria-hidden="true"
      className={`font-bold text-violet-600 ${compact ? "text-2xl" : "text-3xl"}`}
    >
      ↔
    </span>
    Palindromaker
  </>
);

const BrandLink = ({ compact = false, docId }: { compact?: boolean; docId?: string }) => {
  const className = `flex items-center gap-2 font-bold tracking-tight text-gray-900 ${
    compact ? "text-xl max-md:min-h-11" : "text-2xl"
  }`;
  return docId ? (
    <Link to="/d/$id" params={{ id: docId }} search={(previous) => previous} className={className}>
      <BrandContent compact={compact} />
    </Link>
  ) : (
    <Link to="/saved" className={className}>
      <BrandContent compact={compact} />
    </Link>
  );
};

const NavLink = ({
  entry,
  pathname,
  docId,
  className,
  onClick,
}: {
  entry: NavEntry;
  pathname: string;
  docId?: string;
  className: (active: boolean) => string;
  onClick?: () => void;
}) => {
  const { t } = useI18n();
  const active = entry.activeWhen?.(pathname) ?? pathname === entry.path;
  // Editor is already the current page while a document is open; pointing
  // at that same document keeps the editor mounted instead of routing
  // through the launcher and back.
  if (docId && entry.path === "/") {
    return (
      <Link
        to="/d/$id"
        params={{ id: docId }}
        search={(previous) => previous}
        aria-current="page"
        onClick={onClick}
        className={className(active)}
      >
        {t(entry.labelKey)}
      </Link>
    );
  }
  return (
    <Link
      to={entry.path}
      aria-current={active ? "page" : undefined}
      onClick={onClick}
      className={className(active)}
    >
      {t(entry.labelKey)}
    </Link>
  );
};

// the phone menu: the ☰ button and the panel with the links and the
// language select. Mounted keyed by the route, so any navigation remounts
// it closed — no effect has to watch the route to reset the state.
const MobileMenu = ({ pathname, docId }: { pathname: string; docId?: string }) => {
  const { t } = useI18n();
  const { open, toggle, close, triggerRef, panelRef, panelId } = useDisclosure();

  return (
    <nav aria-label={t("nav.aria")} className="md:hidden">
      <div className="flex h-14 w-full items-center gap-3 px-5">
        <BrandLink compact docId={docId} />
        <button
          type="button"
          ref={triggerRef}
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={t("nav.menu")}
          title={t("nav.menu")}
          onClick={toggle}
          className="ml-auto inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-700 transition hover:bg-gray-50 max-md:min-h-11 max-md:min-w-11"
        >
          {open ? (
            <XMarkIcon aria-hidden="true" className="h-5 w-5" />
          ) : (
            <Bars3Icon aria-hidden="true" className="h-5 w-5" />
          )}
        </button>
      </div>
      <div
        id={panelId}
        ref={panelRef}
        hidden={!open}
        className="border-b border-gray-200 bg-white px-5 pb-4 pt-2 shadow-lg"
      >
        <div className="flex flex-col">
          {NAV_ENTRIES.map((entry) => (
            <NavLink
              key={entry.path}
              entry={entry}
              pathname={pathname}
              docId={docId}
              className={panelLinkClass}
              // same-page clicks leave the route unchanged, so the link
              // itself has to close the panel
              onClick={() => close()}
            />
          ))}
        </div>
        <div className="mt-3 border-t border-gray-100 pt-3">
          <LanguageSwitcher showLabel />
        </div>
        {/* a quiet way for testers to reach the author from any page */}
        <a
          href={feedbackHref(t("about.feedbackSubject"))}
          className="mt-2 flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-gray-600 transition hover:bg-gray-50"
        >
          {t("nav.feedback")}
        </a>
      </div>
    </nav>
  );
};

// the site's navigation bar: sticky, brand left, links and the language
// select right. On phones the links and the select collapse into the menu
// panel, opened from the ☰ button.
export default function SiteHeader() {
  const { t } = useI18n();
  const pathname = useRouterState({
    select: ({ location }) => location.pathname,
  });
  const pathDocId = documentIdFromPathname(pathname);
  const liveDocId = useLiveDocumentId();
  // A missing or deleted document is not live, so its brand/Editor links go
  // home instead of trapping the reader on the same dead route.
  const docId = liveDocId !== null && pathDocId === liveDocId ? pathDocId : "";

  return (
    <header className="sticky top-0 z-20 border-b border-gray-200 bg-white/90 shadow-sm backdrop-blur">
      {/* 50.5rem = the 48rem content column + the page's 2x1.25rem gutters.
          At xl the header matches the editor's 77rem shell (the 48rem column
          plus the 25rem finder rail) on every page, so the brand and links
          stay put when switching pages; narrower pages center under it. */}
      <nav
        aria-label={t("nav.aria")}
        className="mx-auto hidden h-14 w-full max-w-[50.5rem] items-center gap-2 px-5 md:flex xl:max-w-[77rem] xl:gap-4"
      >
        <BrandLink docId={docId || undefined} />
        <div className="ml-auto flex items-center gap-2 xl:gap-4">
          {NAV_ENTRIES.map((entry) => (
            <NavLink
              key={entry.path}
              entry={entry}
              pathname={pathname}
              docId={docId || undefined}
              className={desktopLinkClass}
            />
          ))}
          <LanguageSwitcher />
        </div>
      </nav>

      <MobileMenu key={pathname} pathname={pathname} docId={docId || undefined} />
    </header>
  );
}
