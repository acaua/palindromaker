import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";

import ArcLayer from "@/components/arc-layer";
import { drawArc, watchWrapping } from "@/lib/arc-drawing";
import type { ArcDrawing } from "@/lib/arc-drawing";
import type { ReaderAnalysis } from "@/lib/reader-analysis";

// The reader's Mirror arc: it joins the word around the chosen letter to its
// mirror, from the moment the page opens.
export default function ReaderArc({
  textRef,
  analysis,
  ordinal,
}: {
  // the element holding the paragraphs, whose letters carry `data-grapheme`
  textRef: RefObject<HTMLElement | null>;
  analysis: ReaderAnalysis;
  // the chosen letter
  ordinal: number;
}) {
  const layerRef = useRef<HTMLDivElement>(null);
  const [arc, setArc] = useState<ArcDrawing | null>(null);

  useEffect(() => {
    const layer = layerRef.current;
    const root = textRef.current;
    if (!layer || !root) return;
    const { reading, normalized } = analysis;
    const select = (range: Range, from: number, to: number) => {
      const start = root.querySelector(`[data-grapheme="${from}"]`);
      const end = root.querySelector(`[data-grapheme="${to}"]`);
      if (!start || !end) return;
      range.setStart(start, 0);
      range.setEnd(end, end.childNodes.length);
    };
    let frame: number | undefined;
    const showSoon = () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() =>
        setArc(drawArc({ root, reading, text: normalized, select }, ordinal, layer)),
      );
    };
    showSoon();
    const stopWatching = watchWrapping(layer, showSoon);
    return () => {
      stopWatching();
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, [textRef, analysis, ordinal]);

  return <ArcLayer layerRef={layerRef} arc={arc} />;
}
