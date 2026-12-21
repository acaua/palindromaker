import { buttonClass, cardClass } from "@/components/ui";
import { useI18n } from "@/hooks/use-i18n";

// Shown instead of the editor when another live tab already owns this
// document: choose a copy, edit here anyway, or (once the other tab lets go)
// open it here.
export default function OpenElsewhere({
  label,
  free,
  copyBusy,
  failed,
  onOpenHere,
  onOpenCopy,
  onEditHere,
}: {
  label: string;
  free: boolean;
  copyBusy: boolean;
  failed: boolean;
  onOpenHere: () => void;
  onOpenCopy: () => void;
  onEditHere: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className={`mt-5 p-6 md:p-8 ${cardClass}`}>
      <h1
        tabIndex={-1}
        className="text-xl font-semibold tracking-tight text-gray-900 outline-none md:text-2xl"
      >
        {t("openElsewhere.title")}
      </h1>
      {label !== "" && (
        <p className="mt-2 line-clamp-2 break-words text-sm font-medium text-gray-700">{label}</p>
      )}
      <p className="mt-3 text-sm leading-6 text-gray-600">{t("openElsewhere.body")}</p>
      {failed && (
        <p role="alert" className="mt-3 text-sm text-amber-900">
          {t("openElsewhere.failed")}
        </p>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        {free ? (
          <button type="button" onClick={onOpenHere} className={buttonClass()}>
            {t("openElsewhere.openHere")}
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={onOpenCopy}
              disabled={copyBusy}
              className={buttonClass()}
            >
              {t("openElsewhere.openCopy")}
            </button>
            <button
              type="button"
              onClick={onEditHere}
              className={buttonClass({ variant: "secondary" })}
            >
              {t("openElsewhere.editHere")}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
