import { useMemo } from "react";
import { Link } from "@tanstack/react-router";

import PageHeading from "@/components/page-heading";
import ReaderMain from "@/components/reader-main";
import { buttonClass } from "@/components/ui";
import { useI18n } from "@/hooks/use-i18n";
import { feedbackHref } from "@/lib/feedback";
import { letterClasses } from "@/lib/letter-palette";
import { analyzeReaderText } from "@/lib/reader-analysis";
import { sampleContent } from "@/lib/sample";
import { textHash } from "@/lib/share-link";
import type { UiLanguage } from "@/lib/i18n";

const SOURCE_URL = "https://github.com/acaua/palindromaker";

// the page's colored example: the language's own sample palindrome, opening
// the reader on the same #t= payload a copied link carries, so the sentence
// that explains the colors has something to point at
function SamplePalindrome({ lang, caption }: { lang: UiLanguage; caption: string }) {
  const text = sampleContent(lang);
  const analysis = useMemo(() => analyzeReaderText(text), [text]);
  return (
    <figure className="rounded-lg border border-gray-100 bg-gray-50/60 px-3 py-2 md:px-4 md:py-3">
      <figcaption className="text-xs text-gray-500">{caption}</figcaption>
      <Link
        to="/p"
        hash={textHash(text)}
        aria-label={text}
        className="mt-1 flex font-mono text-base leading-7 tracking-wide text-gray-900 underline decoration-gray-400 underline-offset-4 hover:decoration-gray-900 md:text-lg md:leading-8 max-md:min-h-11 max-md:items-center"
      >
        {analysis.lines.map((line) => (
          <span key={line.id} className="block">
            {line.graphemes.map((grapheme) => (
              <span
                key={grapheme.index}
                className={letterClasses({ center: grapheme.role.center, gap: grapheme.role.gap })}
              >
                {grapheme.value}
              </span>
            ))}
          </span>
        ))}
      </Link>
    </figure>
  );
}

const linkBase = buttonClass({ variant: "link", size: "sm" });

// the About page: plain prose in the same column the editor uses, so both
// routes read as one site
export default function AboutPage() {
  const { t, lang } = useI18n();
  return (
    <ReaderMain>
      <div className="mx-auto w-full max-w-3xl">
        <PageHeading>{t("about.title")}</PageHeading>
        <div className="mt-4 space-y-4 text-sm leading-6 text-gray-600 md:mt-5 md:text-base md:leading-7">
          <p>{t("about.body1")}</p>
          <SamplePalindrome lang={lang} caption={t("about.sample")} />
          <p>{t("about.body2")}</p>
          <p>{t("about.body3")}</p>
          <p>{t("about.body4")}</p>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Link to="/explore" className={linkBase}>
              {t("nav.explore")}
            </Link>
            <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer" className={linkBase}>
              {t("about.source")}
            </a>
          </div>
          <section aria-labelledby="about-feedback" className="mt-8 border-t border-gray-200 pt-5">
            <h2 id="about-feedback" className="text-base font-semibold text-gray-900 md:text-lg">
              {t("about.feedbackTitle")}
            </h2>
            <p className="mt-2 text-sm leading-6 text-gray-600 md:text-base md:leading-7">
              {t("about.feedbackBody")}
            </p>
            <a
              href={feedbackHref(t("about.feedbackSubject"))}
              className={`mt-3 ${buttonClass({ variant: "secondary" })}`}
            >
              {t("nav.feedback")}
            </a>
          </section>
          <section className="mt-8 border-t border-gray-200 pt-5">
            <h2 className="text-base font-semibold text-gray-900 md:text-lg">
              {t("about.licensesTitle")}
            </h2>
            <div className="mt-2 space-y-2 text-sm leading-6 text-gray-600 md:text-base md:leading-7">
              <p>{t("about.codeLicense")}</p>
              <p>{t("about.dataLicense")}</p>
              <p>{t("about.privacy")}</p>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <a
                  href={`${SOURCE_URL}/blob/main/LICENSE`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={linkBase}
                >
                  {t("about.licenseCode")}
                </a>
                <a
                  href="/dictionary/NOTICE"
                  target="_blank"
                  rel="noopener noreferrer"
                  className={linkBase}
                >
                  {t("about.licenseData")}
                </a>
                <a
                  href={`${SOURCE_URL}/blob/main/THIRD_PARTY_NOTICES.md`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={linkBase}
                >
                  {t("about.licenseNotices")}
                </a>
              </div>
            </div>
          </section>
        </div>
      </div>
    </ReaderMain>
  );
}
