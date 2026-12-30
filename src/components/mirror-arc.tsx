import { useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import type { Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

import ArcLayer from "@/components/arc-layer";
import { drawArc, watchWrapping } from "@/lib/arc-drawing";
import type { ArcDrawing } from "@/lib/arc-drawing";
import { analyzeDoc } from "@/lib/doc-analysis";
import { caretOrdinal, characterEnd } from "@/lib/palindrome-extension";

// how long the writer has to pause before it appears
const PAUSE_MS = 600;

const draw = (view: EditorView, layer: Element, floor: Element | null): ArcDrawing | null => {
  const { state } = view;
  if (!state.selection.empty) return null;
  const analysis = analyzeDoc(state.doc);
  const ordinal = caretOrdinal(state, analysis);
  if (ordinal === undefined) return null;
  const select = (range: Range, from: number, to: number) => {
    const start = view.domAtPos(from, 1);
    const end = view.domAtPos(characterEnd(state.doc, to), -1);
    range.setStart(start.node, start.offset);
    range.setEnd(end.node, end.offset);
  };
  return drawArc({ root: view.dom, ...analysis, select }, ordinal, layer, floor);
};

// The editor's Mirror arc: it joins the word at the caret to its mirror, after
// a pause in the typing or as soon as the caret moves.
export default function MirrorArc({
  editor,
  floorId,
}: {
  editor: Editor;
  // an element at the bottom of the sheet the curve must stay above, if shown
  floorId: string;
}) {
  const layerRef = useRef<HTMLDivElement>(null);
  const [arc, setArc] = useState<ArcDrawing | null>(null);

  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let frame: number | undefined;
    // typing hides it; until the pause is over, only a caret move brings it
    // back: a new line can resize the sheet mid-word
    let waiting = false;

    const show = () => {
      waiting = false;
      if (!editor.isInitialized || editor.isDestroyed) return;
      setArc(draw(editor.view, layer, document.getElementById(floorId)));
    };
    const showSoon = () => {
      if (waiting) return;
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(show);
    };
    const onTransaction = ({ transaction }: { transaction: Transaction }) => {
      if (transaction.docChanged) {
        waiting = true;
        if (frame !== undefined) cancelAnimationFrame(frame);
        clearTimeout(timer);
        setArc(null);
        timer = setTimeout(show, PAUSE_MS);
      } else if (transaction.selectionSet && !editor.view.composing) {
        clearTimeout(timer);
        waiting = false;
        showSoon();
      }
    };

    editor.on("transaction", onTransaction);
    editor.on("create", showSoon);
    const stopWatching = watchWrapping(layer, showSoon);
    return () => {
      editor.off("transaction", onTransaction);
      editor.off("create", showSoon);
      stopWatching();
      clearTimeout(timer);
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, [editor, floorId]);

  return <ArcLayer layerRef={layerRef} arc={arc} />;
}
