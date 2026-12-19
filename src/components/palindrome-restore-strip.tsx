import { buttonClass } from "@/components/ui";
import { useI18n } from "@/hooks/use-i18n";
import { interpolate } from "@/lib/i18n";
import { formatClockTime } from "@/lib/relative-time";

// One dismissible offer after the text flips from a palindrome to not: bring
// back the newest palindromic version. Restoring still snapshots the current
// text first (the editor owns that guard), and nothing ever auto-restores.
export default function PalindromeRestoreStrip({
  at,
  failed,
  onRestore,
  onDismiss,
}: {
  at: string;
  failed: boolean;
  onRestore: () => void;
  onDismiss: () => void;
}) {
  const { lang, t } = useI18n();
  return (
    <div
      role="status"
      className="mt-3 rounded-xl border border-violet-200 bg-violet-50 px-3 py-2 text-sm text-violet-950"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 flex-1">
          {interpolate(t("palindromeRestore.message"), {
            time: formatClockTime(at, lang),
          })}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onRestore} className={buttonClass({ size: "sm" })}>
            {t("history.restore")}
          </button>
          <button
            type="button"
            onClick={onDismiss}
            className={buttonClass({ variant: "ghost", size: "sm" })}
          >
            {t("palindromeRestore.dismiss")}
          </button>
        </div>
      </div>
      {failed && (
        <p role="alert" className="mt-1 text-amber-900">
          {t("history.restoreFailed")}
        </p>
      )}
    </div>
  );
}
