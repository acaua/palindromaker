import { Link, useRouterState } from "@tanstack/react-router";
import { Bars3Icon, XMarkIcon } from "@heroicons/react/24/outline";

import LanguageSwitcher from "@/components/language-switcher";
import { useDisclosure } from "@/hooks/use-disclosure";
import { useI18n } from "@/hooks/use-i18n";
import { useLiveDocumentId } from "@/hooks/use-live-document-id";
import { documentIdFromPathname } from "@/lib/document-route";
import { feedbackHref } from "@/lib/feedback";
import { ABOUT_ENTRY, NAV_ENTRIES } from "@/lib/navigation";
import type { NavEntry } from "@/lib/navigation";

const desktopLinkClass = (active: boolean) =>
  `whitespace-nowrap text-sm ${active ? "font-semibold text-violet-700" : "font-medium text-gray-600 transition hover:text-gray-900"}`;

const panelLinkClass = (active: boolean) =>
  `block rounded-lg px-3 py-2.5 text-sm max-md:min-h-11 ${active ? "bg-violet-50 font-semibold text-violet-700" : "font-medium text-gray-700 transition hover:bg-gray-50"}`;

// On an open document the brand is the document itself, so the editor is not
// remounted and its undo history and caret survive. Off the editor it opens
// the Library (the root starts a brand-new palindrome, which the logo must not
// do by accident). The page's visible name lives in the header, not in a
// heading, so each page carries its own h1
const BrandLink = ({ docId }: { docId?: string }) => {
  const className =
    "flex items-center gap-2 text-xl font-bold tracking-tight text-gray-900 max-md:min-h-11 md:text-2xl";
  const content = (
    <>
      <span aria-hidden="true" className="text-2xl font-bold text-violet-600 md:text-3xl">
        ↔
      </span>
      Palindromaker
    </>
  );
  return docId ? (
    <Link to="/d/$id" params={{ id: docId }} search={(previous) => previous} className={className}>
      {content}
    </Link>
  ) : (
    <Link to="/saved" className={className}>
      {content}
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

// The ☰ menu: About, the interface language and feedback everywhere, plus the
// main links on phones, where the bar has no room for them. Mounted keyed by
// the route, so any navigation remounts it closed — no effect has to watch the
// route to reset the state.
const HeaderMenu = ({ pathname, docId }: { pathname: string; docId?: string }) => {
  const { t } = useI18n();
  const { open, toggle, close, triggerRef, panelRef, panelId } = useDisclosure();
  const Icon = open ? XMarkIcon : Bars3Icon;

  return (
    <>
      <button
        type="button"
        ref={triggerRef}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={t("nav.menu")}
        title={t("nav.menu")}
        onClick={toggle}
        className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-700 transition hover:bg-gray-50 max-md:ml-auto max-md:min-h-11 max-md:min-w-11"
      >
        <Icon aria-hidden="true" className="h-5 w-5" />
      </button>
      <div
        id={panelId}
        ref={panelRef}
        hidden={!open}
        className="absolute inset-x-0 top-full max-h-[calc(100dvh-3.5rem)] overflow-y-auto border-b border-gray-200 bg-white px-5 pb-4 pt-2 shadow-lg md:left-auto md:right-5 md:mt-1 md:w-80 md:rounded-xl md:border md:p-2"
      >
        <div className="mb-2 border-b border-gray-100 pb-2 md:hidden">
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
        <div className="px-3 py-1">
          <LanguageSwitcher />
        </div>
        <NavLink
          entry={ABOUT_ENTRY}
          pathname={pathname}
          className={panelLinkClass}
          onClick={() => close()}
        />
        {/* a quiet way for testers to reach the author from any page */}
        <a href={feedbackHref(t("about.feedbackSubject"))} className={panelLinkClass(false)}>
          {t("nav.feedback")}
        </a>
      </div>
    </>
  );
};

// the site's navigation bar: sticky, brand left, the main links and the ☰
// menu right. On phones the links move into the menu.
export default function SiteHeader() {
  const { t } = useI18n();
  const pathname = useRouterState({
    select: ({ location }) => location.pathname,
  });
  const pathDocId = documentIdFromPathname(pathname);
  const liveDocId = useLiveDocumentId();
  // A missing or deleted document is not live, so its brand/Editor links go
  // home instead of trapping the reader on the same dead route.
  const docId = liveDocId !== null && pathDocId === liveDocId ? pathDocId : undefined;

  return (
    <header className="sticky top-0 z-20 border-b border-gray-200 bg-white/90 shadow-sm backdrop-blur">
      {/* 50.5rem = the 48rem content column + the page's 2x1.25rem gutters.
          At xl the header matches the editor's 77rem shell (the 48rem column
          plus the 25rem finder rail) on every page, so the brand and links
          stay put when switching pages; narrower pages center under it. */}
      <nav
        aria-label={t("nav.aria")}
        className="relative mx-auto flex h-14 w-full items-center gap-3 px-5 md:max-w-[50.5rem] md:gap-5 xl:max-w-[77rem]"
      >
        <BrandLink docId={docId} />
        <div className="ml-auto hidden items-center gap-5 md:flex">
          {NAV_ENTRIES.map((entry) => (
            <NavLink
              key={entry.path}
              entry={entry}
              pathname={pathname}
              docId={docId}
              className={desktopLinkClass}
            />
          ))}
        </div>
        <HeaderMenu key={pathname} pathname={pathname} docId={docId} />
      </nav>
    </header>
  );
}
