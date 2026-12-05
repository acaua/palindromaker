import { Link } from "@tanstack/react-router";

import PageHeading from "@/components/page-heading";
import { useI18n } from "@/hooks/use-i18n";

const buttonClass =
  "rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-violet-700 max-md:inline-flex max-md:min-h-11 max-md:items-center";

// The router's default 404: reached only after the SPA fallback served the
// app, so the HTTP status is still 200 — `noindex` keeps a mistyped URL out
// of search results even though the host cannot answer with a real 404.
export default function RouteNotFound() {
  const { t } = useI18n();

  return (
    <main className="flex flex-1 flex-col bg-[#faf8f5] px-5 py-10">
      <meta name="robots" content="noindex" />
      <div className="m-auto w-full max-w-3xl">
        <PageHeading>{t("error.notFound.title")}</PageHeading>
        <p className="mt-4 text-sm leading-6 text-gray-600 md:text-base md:leading-7">
          {t("error.notFound.body")}
        </p>
        <p className="mt-6">
          <Link to="/" className={buttonClass}>
            {t("error.home")}
          </Link>
        </p>
      </div>
    </main>
  );
}
