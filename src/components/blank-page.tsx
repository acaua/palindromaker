import type { ReactNode } from "react";

import { useI18n } from "@/hooks/use-i18n";

// What a blank sheet says. It lies over the writing line like a placeholder,
// with the tagline below, so it leaves on the first letter without moving
// anything. Only its buttons take clicks; the rest reach the text under it.
export default function BlankPage({
  example,
  onExample,
  children,
}: {
  // a challenge asks for its own text, so it offers no example
  example: boolean;
  // absent while the editor is still loading
  onExample?: () => void;
  // the way back to earlier work
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const [before, after = ""] = t("blank.start").split("{example}");
  return (
    <div
      data-blank-page=""
      className="pointer-events-none z-10 min-w-0 col-start-1 row-start-1 px-5 pt-5 pb-16 text-[1.6875rem] leading-[1.75] font-medium text-muted md:px-9 md:pt-7 md:text-[2rem]"
    >
      {example ? (
        <p>
          {before}
          <button
            type="button"
            onClick={onExample}
            disabled={onExample === undefined}
            className="pointer-events-auto cursor-pointer rounded text-left font-semibold text-second"
          >
            {t("blank.example")}
          </button>
          {after}
        </p>
      ) : (
        <p>{t("status.startTyping")}</p>
      )}
      <p className="mt-2 max-w-[34em] text-base leading-6 font-normal md:text-lg md:leading-7">
        {t("app.tagline")}
      </p>
      {children}
    </div>
  );
}
