import { ClipboardDocumentIcon } from "@heroicons/react/24/solid";

import { CopyStatus } from "@/components/copy-button";
import { buttonClass } from "@/components/ui";
import { useCopyFeedback } from "@/hooks/use-copy-feedback";
import { useI18n } from "@/hooks/use-i18n";

// The editor's one "your work is not safe" strip. It appears when persistence
// is unavailable (blocked storage) or a write failed, and offers the only
// escape that always works: copy the text out. A failed version snapshot is a
// different message: the document itself is saved.
export type RiskKind = "blocked" | "failed" | "version";

export default function WorkAtRisk({ raw, kind }: { raw: string; kind: RiskKind }) {
  const { t } = useI18n();
  const { copied, failed, copy } = useCopyFeedback();
  const message =
    kind === "blocked"
      ? t("atRisk.blocked")
      : kind === "version"
        ? t("atRisk.versionFailed")
        : t("atRisk.failed");
  const copyLabel = failed ? t("share.copyFailed") : copied ? t("share.copied") : t("atRisk.copy");

  return (
    <div
      role="alert"
      className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
    >
      <p className="min-w-0 flex-1">{message}</p>
      <button
        type="button"
        onClick={() => copy(raw)}
        className={buttonClass({ variant: "secondary", size: "sm" })}
      >
        <ClipboardDocumentIcon aria-hidden="true" className="h-4 w-4" />
        {copyLabel}
      </button>
      {(copied || failed) && <CopyStatus label={copyLabel} />}
    </div>
  );
}
