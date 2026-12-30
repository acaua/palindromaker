import type { ReactNode } from "react";

import { buttonClass } from "@/components/ui";
import { useCopyFeedback } from "@/hooks/use-copy-feedback";

// the one copy live region, shared by CopyButton, the Share dropdown's
// trigger and the at-risk strip: a renamed control is not announced on its
// own, and a failed write has to be announced too
export const CopyStatus = ({ label }: { label: string }) => (
  <span role="status" className="sr-only">
    {label}
  </span>
);

// one transient feedback for every copy action in the app: the visible label
// swaps for sighted users and a polite role="status" live region announces it
// for screen readers. A failed copy says so instead of looking like nothing
// happened.
export default function CopyButton({
  label,
  title,
  copiedLabel,
  failedLabel,
  getText,
  onCopied,
  icon,
  disabled = false,
  variant = "ghost",
  className = "",
}: {
  label: string;
  title: string;
  copiedLabel: string;
  failedLabel: string;
  // read at click time, so the caller builds the payload without it
  // running on every render
  getText: () => string | Promise<string>;
  // only after the clipboard accepted the text
  onCopied?: () => void;
  icon?: ReactNode;
  disabled?: boolean;
  // ghost for inline copies; link beside links; secondary beside other
  // bordered actions
  variant?: "ghost" | "link" | "secondary";
  className?: string;
}) {
  const { copied, failed, copy } = useCopyFeedback();
  const message = failed ? failedLabel : copied ? copiedLabel : null;

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        title={title}
        onClick={() => {
          void Promise.resolve(getText()).then((text) => copy(text, onCopied));
        }}
        className={`${buttonClass({ variant, size: variant === "secondary" ? "md" : "sm" })} ${className}`}
      >
        {icon}
        {message ?? label}
      </button>
      {message && <CopyStatus label={message} />}
    </>
  );
}
