import { Link } from "@tanstack/react-router";

import PageHeading from "@/components/page-heading";
import { buttonClass } from "@/components/ui";
import { useI18n } from "@/hooks/use-i18n";

// The router's default 404: reached only after the SPA fallback served the
// app, so the HTTP status is still 200 — `noindex` keeps a mistyped URL out
// of search results even though the host cannot answer with a real 404.
export default function RouteNotFound() {
  const { t } = useI18n();

  return (
    <main className="flex flex-1 flex-col bg-paper px-5 py-10">
      <meta name="robots" content="noindex" />
      <div className="m-auto w-full max-w-3xl">
        <PageHeading>{t("error.notFound.title")}</PageHeading>
        <p className="mt-4 text-sm leading-6 text-gray-600 md:text-base md:leading-7">
          {t("error.notFound.body")}
        </p>
        <p className="mt-6">
          <Link to="/" className={buttonClass({ size: "lg" })}>
            {t("error.home")}
          </Link>
        </p>
      </div>
    </main>
  );
}
