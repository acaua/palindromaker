import { useI18n } from "@/hooks/use-i18n";
import { useCountdown } from "@/hooks/use-countdown";
import { RATE_LIMIT_SECONDS } from "@/lib/bluesky-api";
import type { SearchPartial } from "@/lib/bluesky-api";
import { retryIn } from "@/lib/i18n";
import type { ThrottleInfo } from "@/lib/throttle";

export interface RetryLineProps {
  message: string;
  tone: "warn" | "error";
  onRetry: () => void;
  retryLabel: string;
  disabled?: boolean;
}

// The throttle message is announced from the status region; the retry
// control — whose label ticks every second while a cooldown runs — stays
// outside it, so a screen reader hears the message once instead of once
// per second.
export const RetryLine = ({
  message,
  tone,
  onRetry,
  retryLabel,
  disabled = false,
}: RetryLineProps) => (
  <p className={`text-sm ${tone === "warn" ? "text-amber-700" : "text-red-700"}`}>
    <span role="status">{message}</span>{" "}
    <button
      type="button"
      onClick={onRetry}
      disabled={disabled}
      className="cursor-pointer underline disabled:cursor-not-allowed max-md:inline-flex max-md:min-h-11 max-md:items-center"
    >
      {retryLabel}
    </button>
  </p>
);

export const ThrottledRetry = ({
  throttle,
  onRetry,
}: {
  throttle: ThrottleInfo;
  onRetry: () => void;
}) => {
  const { lang, t } = useI18n();
  const remaining = useCountdown(throttle.cooldownSeconds, throttle.retryAt);
  return (
    <RetryLine
      message={t("explore.rateLimited")}
      tone="warn"
      onRetry={onRetry}
      retryLabel={remaining > 0 ? retryIn(lang, remaining) : t("explore.retry")}
      disabled={remaining > 0}
    />
  );
};

// A merged tag search can answer for some spellings and be throttled on
// others. The list is still shown, but the surface says it is incomplete and
// holds the retry until the cooldown ends — the same countdown as a fully
// throttled search, because the missing spelling will be rate-limited by the
// same endpoint.
export const PartialResults = ({
  partial,
  onRetry,
}: {
  partial: SearchPartial;
  onRetry: () => void;
}) => {
  const { lang, t } = useI18n();
  const remaining = useCountdown(partial.rateLimited ? RATE_LIMIT_SECONDS : 0, partial.retryAt);
  const held = partial.rateLimited && remaining > 0;
  return (
    <RetryLine
      message={partial.rateLimited ? t("explore.partialRateLimited") : t("explore.partialError")}
      tone="warn"
      onRetry={onRetry}
      retryLabel={held ? retryIn(lang, remaining) : t("explore.retry")}
      disabled={held}
    />
  );
};
