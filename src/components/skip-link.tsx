import { useI18n } from "@/hooks/use-i18n";

// The first keyboard stop on every page. It focuses the page's main content
// directly instead of following an anchor: /p owns location.hash for #t= and
// #b= payloads, so navigating to "#main-content" would make the reader lose
// its shared text.
export default function SkipLink() {
  const { t } = useI18n();

  const skip = () => {
    const main = document.querySelector<HTMLElement>("main");
    if (!main) return;
    if (!main.hasAttribute("tabindex")) main.tabIndex = -1;
    main.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  };

  return (
    <button
      type="button"
      onClick={skip}
      className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-lg focus:bg-violet-600 focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white focus:shadow-raised"
    >
      {t("nav.skipToContent")}
    </button>
  );
}
