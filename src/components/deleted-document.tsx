import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";

import { useAppEnvironment } from "@/components/app-environment-context";
import PageHeading from "@/components/page-heading";
import { buttonClass } from "@/components/ui";
import { useI18n } from "@/hooks/use-i18n";
import { trashFor } from "@/lib/trash";

// A deleted document is no longer in the index, but its content is still in
// IndexedDB behind the trash pointer. Opening its URL must not silently edit
// it back into the library; this is the one place that can bring it back.
export default function DeletedDocument({
  id,
  onRestored,
}: {
  id: string;
  onRestored: () => void;
}) {
  const { storage, documents, prefs } = useAppEnvironment();
  const { t } = useI18n();
  const trash = useMemo(() => trashFor(storage, documents), [storage, documents]);
  const [entry] = useState(() => trash.list().find((item) => item.id === id) ?? null);
  const [state, setState] = useState<"idle" | "gone" | "restoreFailed" | "purgeFailed">("idle");
  const [confirmPurge, setConfirmPurge] = useState(false);

  const restore = () => {
    void trash.restore(id).then((ok) => {
      if (!ok) {
        setState("restoreFailed");
        return;
      }
      prefs.write({ lastDocId: id });
      onRestored();
    });
  };

  const purge = () => {
    void trash.purge(id).then((ok) => setState(ok ? "gone" : "purgeFailed"));
  };

  return (
    <div className="mx-auto w-full max-w-3xl xl:max-w-[77rem] xl:px-5">
      <div className="w-full xl:max-w-3xl">
        <PageHeading>{t("deleted.title")}</PageHeading>
        <p className="mt-4 max-w-2xl text-sm leading-6 text-gray-600 md:text-base md:leading-7">
          {t("deleted.hint")}
        </p>
        {entry && (entry.meta.title || entry.meta.preview) && (
          <p className="mt-4 line-clamp-3 whitespace-pre-wrap break-words rounded-lg bg-gray-50 p-3 text-sm text-gray-900">
            {entry.meta.title ?? entry.meta.preview}
          </p>
        )}

        {state === "gone" ? (
          <p role="status" className="mt-5 text-sm text-gray-600">
            {t("deleted.gone")}
          </p>
        ) : (
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <button type="button" onClick={restore} className={buttonClass()}>
              {t("deleted.restore")}
            </button>
            {confirmPurge ? (
              <>
                <button
                  type="button"
                  onClick={purge}
                  className={buttonClass({ variant: "danger" })}
                >
                  {t("deleted.purgeConfirm")}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmPurge(false)}
                  className={buttonClass({ variant: "ghost" })}
                >
                  {t("saved.cancel")}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmPurge(true)}
                className={buttonClass({ variant: "danger" })}
              >
                {t("deleted.purge")}
              </button>
            )}
          </div>
        )}

        {(state === "restoreFailed" || state === "purgeFailed") && (
          <p role="alert" className="mt-4 text-sm text-amber-900">
            {t(state === "purgeFailed" ? "deleted.purgeFailed" : "saved.restoreFailedDoc")}
          </p>
        )}

        <p className="mt-6">
          <Link to="/saved" className={buttonClass({ size: "lg" })}>
            {t("nav.saved")}
          </Link>
        </p>
      </div>
    </div>
  );
}
