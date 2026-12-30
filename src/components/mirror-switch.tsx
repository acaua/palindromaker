import { useI18n } from "@/hooks/use-i18n";

// Mirror editing on or off. It sits beside the title, so while a title is being
// edited on a phone its words give the title their room (the name stays for
// screen readers).
export default function MirrorSwitch({
  checked,
  describedBy,
  onToggle,
}: {
  checked: boolean;
  // the hint inside the sheet, while there is one
  describedBy?: string;
  onToggle: () => void;
}) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-describedby={describedBy}
      data-mirror-switch=""
      // keep the editor focus (and caret) when switching
      onMouseDown={(event) => event.preventDefault()}
      onClick={onToggle}
      className="ml-auto inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-end gap-2 rounded-full text-base font-medium text-main max-[22.5rem]:text-sm"
    >
      {/* the transparent borders are what high-contrast mode draws */}
      <span
        aria-hidden="true"
        className={`flex h-6 w-10 shrink-0 items-center rounded-full border border-transparent px-0.5 transition-colors ${
          checked ? "justify-end bg-second" : "justify-start bg-switch-off"
        }`}
      >
        <span className="h-[1.125rem] w-[1.125rem] rounded-full border border-transparent bg-white" />
      </span>
      <span className="max-md:group-has-[input:focus]/title:sr-only">{t("mode.mirror")}</span>
    </button>
  );
}
