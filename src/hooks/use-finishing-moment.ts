import { useEffect, useState } from "react";
import type { Editor } from "@tiptap/react";

import type { Challenge } from "@/lib/challenge";
import { isFinishingEdit } from "@/lib/finishing-moment";
import { mirrorEnabled } from "@/lib/mirror-extension";

// as long as the longer of the two animations in globals.css
const MOMENT_MS = 1400;

// True for a moment after the edit that finishes a palindrome or a challenge.
export const useFinishingMoment = (editor: Editor | null, challenge: Challenge | null): boolean => {
  const [active, setActive] = useState(false);
  useEffect(() => {
    if (!editor) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onTransaction = ({
      transaction,
    }: {
      transaction: Parameters<typeof isFinishingEdit>[0]["transaction"];
    }) => {
      const { state } = editor;
      if (
        !isFinishingEdit({ transaction, after: state.doc, mirror: mirrorEnabled(state), challenge })
      ) {
        return;
      }
      setActive(true);
      clearTimeout(timer);
      timer = setTimeout(() => setActive(false), MOMENT_MS);
    };
    editor.on("transaction", onTransaction);
    return () => {
      clearTimeout(timer);
      editor.off("transaction", onTransaction);
    };
  }, [editor, challenge]);
  return active;
};
