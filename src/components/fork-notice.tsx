import { buttonClass } from "@/components/ui";
import { useI18n } from "@/hooks/use-i18n";

// Shown once on a copy a save race created: the tab moved to a separate
// document so the other tab's reading stayed untouched.
export default function ForkNotice({ onDismiss }: { onDismiss: () => void }) {
  const { t } = useI18n();
  return (
    <div
      role="status"
      className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950"
    >
      <p className="min-w-0 flex-1">{t("forkNotice.message")}</p>
      <button
        type="button"
        onClick={onDismiss}
        className={buttonClass({ variant: "ghost", size: "sm" })}
      >
        {t("forkNotice.dismiss")}
      </button>
    </div>
  );
}
