import { useMemo } from "react";
import { Link } from "@tanstack/react-router";

import PageHeading from "@/components/page-heading";
import { useI18n } from "@/hooks/use-i18n";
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

const linkBase =
  "inline-flex items-center rounded-lg px-2 py-1.5 text-sm font-medium text-violet-700 hover:bg-gray-100 max-md:min-h-11";

// the About page: plain prose in the same column the editor uses, so both
// routes read as one site
export default function AboutPage() {
  const { t, lang } = useI18n();
  return (
    <main className="flex flex-1 flex-col px-5 pb-10 pt-6 md:pt-10">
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
        </div>
      </div>
    </main>
  );
}
