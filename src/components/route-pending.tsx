import { useI18n } from "@/hooks/use-i18n";

// The lazy route chunks resolve after the shell paints, so this stands in for
// the editor card: a skeleton with roughly the same footprint, plus a status
// message for screen readers. `motion-safe` keeps the pulse out of reduced
// motion preferences.
export default function RoutePending() {
  const { t } = useI18n();

  return (
    <main className="flex flex-1 flex-col bg-[#faf8f5] px-5 py-5">
      <div className="m-auto w-full max-w-3xl">
        <h1 className="sr-only">{t("app.loading")}</h1>
        <div
          aria-hidden="true"
          className="h-5 w-56 rounded bg-gray-200/70 motion-safe:animate-pulse"
        />
        <div
          aria-hidden="true"
          className="mt-6 h-72 rounded-xl bg-white shadow-[0_1px_3px_rgba(0,0,0,0.06)] motion-safe:animate-pulse"
        />
      </div>
    </main>
  );
}
