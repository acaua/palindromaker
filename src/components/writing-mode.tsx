import { segmentedItemClass, segmentedTrackClass } from "@/components/ui";
import { useI18n } from "@/hooks/use-i18n";
import type { MessageKey } from "@/lib/i18n";
import type { WordInsertMode } from "@/lib/word-insert";

const hintKeys: Record<WordInsertMode, MessageKey> = {
  mirrored: "mode.hintMirror",
  paused: "mode.hintPaused",
  caret: "mode.hintFree",
};

// The two ways to write, named, at the top of the card: mirror editing on or
// off. The line below says what the next letter will do, including when mirror
// editing is on but waiting for the text to read the same both ways.
export default function WritingMode({
  mirror,
  insertMode,
  onChange,
}: {
  mirror: boolean;
  insertMode: WordInsertMode;
  onChange: (mirror: boolean) => void;
}) {
  const { t } = useI18n();
  const options = [
    { name: "mirror", selected: mirror, value: true, key: "mode.mirror" },
    { name: "free", selected: !mirror, value: false, key: "mode.free" },
  ] as const;
  return (
    <div className="flex flex-col gap-2 border-b border-line px-4 py-3 md:flex-row md:items-center md:gap-4 md:px-5">
      <div
        role="group"
        aria-label={t("mode.aria")}
        className={`grid shrink-0 grid-cols-2 ${segmentedTrackClass("sheet")}`}
      >
        {options.map(({ name, selected, value, key }) => (
          <button
            key={name}
            type="button"
            data-writing-mode={name}
            aria-pressed={selected}
            // keep the editor focus (and caret) when switching
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              if (!selected) onChange(value);
            }}
            className={segmentedItemClass(selected)}
          >
            {t(key)}
          </button>
        ))}
      </div>
      <p className="text-xs leading-5 text-muted">{t(hintKeys[insertMode])}</p>
    </div>
  );
}
