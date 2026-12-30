import { useEffect, useState } from "react";

import { useAppEnvironment } from "@/components/app-environment-context";
import { buttonClass } from "@/components/ui";
import { useI18n } from "@/hooks/use-i18n";
import type { DocumentMeta } from "@/lib/documents";
import { interpolate } from "@/lib/i18n";
import { lastEditedDocument } from "@/lib/open-document";

// The way back to unfinished work: "/" always starts a new palindrome, so a
// blank one offers the document edited last. It is the last
// thing on the blank sheet, so arriving late or leaving with the first letter
// moves nothing.
export default function ContinueLast({
  docId,
  onContinue,
}: {
  docId: string;
  onContinue: (docId: string) => void;
}) {
  const environment = useAppEnvironment();
  const { t } = useI18n();
  const [last, setLast] = useState<DocumentMeta | null>(null);

  useEffect(() => {
    let cancelled = false;
    void lastEditedDocument(environment, docId).then((entry) => {
      if (!cancelled) setLast(entry);
    });
    return () => {
      cancelled = true;
    };
  }, [environment, docId]);

  if (!last) return null;
  return (
    <button
      type="button"
      onClick={() => onContinue(last.id)}
      className={`${buttonClass({ variant: "secondary" })} pointer-events-auto mt-4 max-w-full leading-5`}
    >
      <span className="truncate">
        {interpolate(t("continue.last"), { title: last.title ?? last.preview })}
      </span>
    </button>
  );
}
