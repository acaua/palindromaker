import type { ErrorComponentProps } from "@tanstack/react-router";

import PageHeading from "@/components/page-heading";
import { useI18n } from "@/hooks/use-i18n";

const buttonClass =
  "rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-violet-700 max-md:inline-flex max-md:min-h-11 max-md:items-center";
const secondaryClass =
  "rounded-lg px-4 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-gray-100 max-md:inline-flex max-md:min-h-11 max-md:items-center";

// The router's default render-error fallback. It deliberately shows no error
// message (messages can leak internals and are not translated) and uses a
// plain anchor for home: the router itself may be what failed.
export default function RouteError({ reset }: ErrorComponentProps) {
  const { t } = useI18n();

  return (
    <main className="flex flex-1 flex-col bg-[#faf8f5] px-5 py-10">
      <div className="m-auto w-full max-w-3xl">
        <PageHeading>{t("error.generic.title")}</PageHeading>
        <p className="mt-4 text-sm leading-6 text-gray-600 md:text-base md:leading-7">
          {t("error.generic.body")}
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" onClick={reset} className={buttonClass}>
            {t("error.retry")}
          </button>
          <a href="/" className={secondaryClass}>
            {t("error.home")}
          </a>
        </div>
      </div>
    </main>
  );
}
