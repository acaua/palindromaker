import { buttonClass } from "@/components/ui";
import { useI18n } from "@/hooks/use-i18n";
import { formatRelativeTime } from "@/lib/relative-time";

// A conflicted tab's losing text is kept in `conflict-recovery.ts`; this is
// the one offer to bring it back. It sits in the same slot as the at-risk
// strip, and recovery is undoable because it replaces the editor content.
export default function ConflictRecovery({
  at,
  failed = false,
  onRecover,
  onDiscard,
}: {
  at: string;
  failed?: boolean;
  onRecover: () => void;
  onDiscard: () => void;
}) {
  const { lang, t } = useI18n();
  return (
    <div
      role="alert"
      className="mt-3 rounded-xl border border-violet-200 bg-violet-50 px-3 py-2 text-sm text-violet-950"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 flex-1">
          {t("conflict.recover")}{" "}
          <time dateTime={at} className="text-violet-700">
            {formatRelativeTime(at, lang)}
          </time>
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onRecover} className={buttonClass({ size: "sm" })}>
            {t("conflict.recoverAction")}
          </button>
          <button
            type="button"
            onClick={onDiscard}
            className={buttonClass({ variant: "ghost", size: "sm" })}
          >
            {t("conflict.discard")}
          </button>
        </div>
      </div>
      {failed && <p className="mt-1 text-amber-900">{t("history.restoreFailed")}</p>}
    </div>
  );
}
