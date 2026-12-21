import type { ReactNode } from "react";

import { MIRROR_MATCH_MARKERS, MIRROR_MATCH_ORDER } from "@/components/mirror-match-markers";
import { useI18n } from "@/hooks/use-i18n";
import { letterClasses } from "@/lib/letter-palette";
import type { LetterRole } from "@/lib/letter-palette";
import type { Highlights } from "@/lib/palindrome-extension";

const ALL: Highlights = { center: true, gap: true, mirror: true };

const item = "flex items-center gap-1.5";
const sample = "inline-block px-1.5 py-1 font-mono text-sm leading-5 text-gray-900";
const icon = "h-3 w-3 shrink-0";

// the markers the word finder puts next to each result
export function FinderLegend() {
  const { t } = useI18n();
  return (
    <footer
      aria-label={t("finder.legendAria")}
      className="flex flex-wrap gap-x-4 gap-y-1 border-t border-gray-100 px-4 py-3 text-xs text-gray-500"
    >
      {MIRROR_MATCH_ORDER.map((match) => {
        const { Icon, className, key } = MIRROR_MATCH_MARKERS[match];
        return (
          <span key={match} className={item}>
            <Icon aria-hidden="true" className={`${icon} ${className}`} />
            {t(key)}
          </span>
        );
      })}
    </footer>
  );
}

// The legend shows sample letters painted with the same role classes the
// editor and reader use, so it teaches the underline shapes as well as the
// colours (the sample itself is hidden from assistive tech).
const LegendRow = ({ samples, children }: { samples: LetterRole[]; children: ReactNode }) => (
  <span className={item}>
    <span aria-hidden="true" className="inline-flex items-center gap-0.5">
      {samples.map((role) => (
        <span key={letterClasses(role)} className={`${sample} ${letterClasses(role)}`}>
          a
        </span>
      ))}
    </span>
    {children}
  </span>
);

// The colours a palindrome surface highlights characters with, listed under the
// card (gray-500 rather than the mockup's gray-400: the legend must pass the
// color-contrast audit on the paper background). The center row is
// shared; the editor's gap is what is left to match, the reader's is what
// breaks the symmetry, and each names its own purple row.
function ColorLegend({
  ariaLabel,
  gap,
  gapLabel,
  mirrorLabel,
  show = ALL,
}: {
  ariaLabel: string;
  gap: LetterRole["gap"];
  gapLabel: string;
  mirrorLabel: string;
  show?: Highlights;
}) {
  const { t } = useI18n();
  return (
    <footer
      aria-label={ariaLabel}
      // the editor's rows come and go with the colors, the caret's last so the
      // others never move; the reserved height keeps the finder below still
      className="mt-5 flex min-h-7 flex-wrap content-start items-center justify-start gap-x-4 gap-y-1 text-xs text-gray-500 max-md:min-h-15"
    >
      {show.center && <LegendRow samples={[{ center: "both" }]}>{t("legend.center")}</LegendRow>}
      {show.gap && <LegendRow samples={[{ gap }]}>{gapLabel}</LegendRow>}
      {show.mirror && (
        <LegendRow samples={[{ mirror: "pivot" }, { mirror: "mirror" }]}>{mirrorLabel}</LegendRow>
      )}
    </footer>
  );
}

// only the colors on screen: a blank page has nothing to explain
export function EditorLegend({ show }: { show: Highlights }) {
  const { t } = useI18n();
  return (
    <ColorLegend
      ariaLabel={t("legend.editorAria")}
      gap="open"
      gapLabel={t("legend.toMatch")}
      mirrorLabel={t("legend.caretMirror")}
      show={show}
    />
  );
}

// the reader's legend: the purple row is a tap-selected mirror pair, not a
// caret — there is no caret in the reader
export function ReaderLegend() {
  const { t } = useI18n();
  return (
    <ColorLegend
      ariaLabel={t("reader.legendAria")}
      gap
      gapLabel={t("legend.breaks")}
      mirrorLabel={t("reader.legendMirror")}
    />
  );
}
