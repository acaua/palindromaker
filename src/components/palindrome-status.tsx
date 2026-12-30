import { CheckCircleIcon, XCircleIcon } from "@heroicons/react/24/solid";

import { useI18n } from "@/hooks/use-i18n";
import { interpolate } from "@/lib/i18n";

// The reader's "what is this text" badge: a verdict on a finished text. A
// broken one names the letters to blame, which the text shows as black blocks.
// The editor has its own, writing-status.tsx, because an unfinished text is not
// a failed one.
export default function PalindromeStatus({
  hasLetters,
  isPalindrome,
  clash,
}: {
  hasLetters: boolean;
  isPalindrome: boolean;
  clash: [string, string] | undefined;
}) {
  const { t } = useI18n();
  const broken = clash
    ? interpolate(t("status.clash"), { a: clash[0], b: clash[1] })
    : t("status.notPalindrome");

  return (
    <span
      role="status"
      aria-live="polite"
      className={`flex items-center gap-2 text-sm font-medium ${
        !hasLetters ? "text-muted" : isPalindrome ? "text-second" : "text-red-700"
      }`}
    >
      {!hasLetters ? (
        <span aria-hidden="true" className="h-4 w-4 shrink-0 rounded-full bg-off" />
      ) : isPalindrome ? (
        <CheckCircleIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
      ) : (
        <XCircleIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
      )}
      {!hasLetters ? t("reader.noLetters") : isPalindrome ? t("status.palindrome") : broken}
    </span>
  );
}
