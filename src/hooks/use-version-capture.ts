import { useCallback, useEffect, useRef, useState } from "react";

import { useAppEnvironment } from "@/components/app-environment-context";
import type { EditorFacts } from "@/lib/editor-facts";
import { mostlyReplaced, shouldCaptureVersion, VERSION_IDLE_MS } from "@/lib/version-policy";
import type { VersionKind } from "@/lib/versions";

export interface VersionCapture {
  // called for a share (and anything else that leaves the app)
  captureNow: (kind: VersionKind) => Promise<boolean>;
  // the drawer's explicit Save version
  saveVersion: () => Promise<boolean>;
  // bumped whenever a version lands, so the drawer can re-read
  revision: number;
}

// Watches the open document and records its timeline: stable text after the
// idle wait, the text being replaced on a wholesale change, a share, and a
// manual Save version. The first text is the baseline, never a version.
export const useVersionCapture = ({
  docId,
  facts,
  onCaptured,
  onFailed,
}: {
  docId: string;
  facts: EditorFacts;
  onCaptured?: (kind: VersionKind) => void;
  onFailed?: () => void;
}): VersionCapture => {
  const { documents, versions } = useAppEnvironment();
  const previousRef = useRef<string | null>(null);
  const dirtyRef = useRef(false);
  const latestRef = useRef(facts);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    latestRef.current = facts;
  }, [facts]);

  const append = useCallback(
    async (text: string, kind: VersionKind) => {
      if (!shouldCaptureVersion(text)) return false;
      const result = await versions.append(docId, { text, kind });
      if (!result.appended) {
        if (result.failed && onFailed) onFailed();
        return false;
      }
      documents.updateVersionMeta(docId, { count: result.count, bytes: result.bytes });
      setRevision((value) => value + 1);
      // a boundary version is the replaced draft, not a user-visible capture
      if (kind !== "boundary") onCaptured?.(kind);
      return true;
    },
    [documents, versions, docId, onCaptured, onFailed],
  );

  const captureNow = useCallback(
    (kind: VersionKind) => append(latestRef.current.raw, kind),
    [append],
  );

  const saveVersion = useCallback(() => captureNow("manual"), [captureNow]);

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
  // the user has actually edited.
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

  return { captureNow, saveVersion, revision };
};
