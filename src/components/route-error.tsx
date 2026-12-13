import { useEffect } from "react";
import type { ErrorComponentProps } from "@tanstack/react-router";

import PageHeading from "@/components/page-heading";
import { buttonClass } from "@/components/ui";
import { useI18n } from "@/hooks/use-i18n";
import { captureError } from "@/lib/error-reporting";

// The router's default render-error fallback. It deliberately shows no error
// message (messages can leak internals and are not translated) and uses a
// plain anchor for home: the router itself may be what failed.
export default function RouteError({ reset, error }: ErrorComponentProps) {
  const { t } = useI18n();

  useEffect(() => {
    if (error) captureError(error, "route");
  }, [error]);

  return (
    <main className="flex flex-1 flex-col bg-paper px-5 py-10">
      <div className="m-auto w-full max-w-3xl">
        <PageHeading>{t("error.generic.title")}</PageHeading>
        <p className="mt-4 text-sm leading-6 text-gray-600 md:text-base md:leading-7">
          {t("error.generic.body")}
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" onClick={reset} className={buttonClass({ size: "lg" })}>
            {t("error.retry")}
          </button>
          <a href="/" className={buttonClass({ variant: "ghost", size: "lg" })}>
            {t("error.home")}
          </a>
        </div>
      </div>
    </main>
  );
}
