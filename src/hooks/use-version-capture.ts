import { useCallback, useEffect, useRef, useState } from "react";

import { useAppEnvironment } from "@/components/app-environment-context";
import type { EditorFacts } from "@/lib/editor-facts";
import { mostlyReplaced, shouldCaptureVersion, VERSION_IDLE_MS } from "@/lib/version-policy";
import { MAX_VERSION_TEXT, appendOutcome } from "@/lib/versions";
import type { AppendOutcome, VersionKind } from "@/lib/versions";

// What a capture did. `present` is the safe no-op (the text is already the
// newest version) and must never be confused with `failed`, which is the only
// outcome a caller has to act on.
export type CaptureOutcome = AppendOutcome;

export interface VersionCapture {
  // called for a share (and anything else that leaves the app)
  captureNow: (kind: VersionKind) => Promise<CaptureOutcome>;
  // the drawer's explicit Save version
  saveVersion: () => Promise<CaptureOutcome>;
  // the star's snapshot: the current text, pinned
  pinCurrent: () => Promise<CaptureOutcome>;
  // bumped whenever a version lands, so the drawer can re-read
  revision: number;
}

// Watches the open document and records its timeline: stable text after the
// idle wait, the text being replaced on a wholesale change, a share, a
// manual Save version, and the star's pin. The text at mount is the baseline,
// never a version unless the document is already in the library (see
// `baseline`), in which case the opened reading is worth keeping.
export const useVersionCapture = ({
  docId,
  facts,
  baseline = false,
  onCaptured,
  onFailed,
}: {
  docId: string;
  facts: EditorFacts;
  // true when the document was already in the library at mount; a pending
  // document (the sample, a blank New) is not captured
  baseline?: boolean;
  onCaptured?: (kind: VersionKind) => void;
  onFailed?: () => void;
}): VersionCapture => {
  const { documents, versions } = useAppEnvironment();
  const previousRef = useRef<string | null>(null);
  const dirtyRef = useRef(false);
  const baselineRef = useRef(false);
  const latestRef = useRef(facts);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    latestRef.current = facts;
  }, [facts]);

  const append = useCallback(
    async (text: string, kind: VersionKind, pinned = false): Promise<CaptureOutcome> => {
      // a pin may be shorter than the capture floor: a two-letter palindrome
      // is a real reading
      if (!pinned && !shouldCaptureVersion(text)) {
        return text.length > MAX_VERSION_TEXT ? "too_long" : "skipped";
      }
      const result = await versions.append(docId, { text, kind, pinned });
      const outcome = appendOutcome(result);
      if (outcome === "failed") onFailed?.();
      if (outcome !== "saved") return outcome;
      documents.updateVersionMeta(docId, { count: result.count, bytes: result.bytes });
      setRevision((value) => value + 1);
      // a boundary version is the replaced draft, not a user-visible capture
      if (kind !== "boundary") onCaptured?.(kind);
      return "saved";
    },
    [documents, versions, docId, onCaptured, onFailed],
  );

  // The opened reading is recorded once for a library document, so an
  // accidental destruction always has a pre-edit copy.
  useEffect(() => {
    if (!baseline || baselineRef.current) return;
    baselineRef.current = true;
    void append(latestRef.current.raw, "manual");
  }, [baseline, append]);

  const captureNow = useCallback(
    (kind: VersionKind) => append(latestRef.current.raw, kind),
    [append],
  );

  const saveVersion = useCallback(() => captureNow("manual"), [captureNow]);

  const pinCurrent = useCallback(() => append(latestRef.current.raw, "manual", true), [append]);

  useEffect(() => {
    const previous = previousRef.current;
    previousRef.current = facts.raw;
    if (previous === null || previous === facts.raw) return;
    dirtyRef.current = true;

    if (mostlyReplaced(previous, facts.raw)) void append(previous, "boundary");
    if (!shouldCaptureVersion(facts.raw)) return;

    const timer = setTimeout(() => {
      void append(latestRef.current.raw, "auto");
    }, VERSION_IDLE_MS);
    return () => clearTimeout(timer);
  }, [facts.raw, append]);

  // Leaving the editor (or the tab) records the text that was being written,
  // so restoring an older version cannot lose it. Nothing is flushed until
  // the user has actually edited. A pin made at the same time is a no-op.
  useEffect(() => {
    const flush = () => {
      if (!dirtyRef.current) return;
      void append(latestRef.current.raw, "auto");
    };
    const onHide = () => flush();
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      flush();
    };
  }, [append]);

  return { captureNow, saveVersion, pinCurrent, revision };
};
