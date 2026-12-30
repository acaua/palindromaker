import { Fragment, useId } from "react";
import type { Ref } from "react";

import type { ArcDrawing } from "@/lib/arc-drawing";

// The curve joining a word to the letters that mirror it. Each end is in the
// other half's color, so it stands out from the text around it. The sheet puts
// this before its text, which is positioned and so painted over it. It only
// decorates: it takes no taps, and the tinted letters already say which letter
// answers which.
export default function ArcLayer({
  layerRef,
  arc,
}: {
  layerRef: Ref<HTMLDivElement>;
  arc: ArcDrawing | null;
}) {
  const inksId = useId();
  return (
    <div
      ref={layerRef}
      aria-hidden="true"
      data-mirror-arc=""
      className="mirror-arc pointer-events-none absolute inset-0"
    >
      {arc && (
        <Fragment key={arc.curve}>
          <svg>
            <linearGradient
              id={inksId}
              gradientUnits="userSpaceOnUse"
              x1={arc.turn.from.x}
              y1={arc.turn.from.y}
              x2={arc.turn.to.x}
              y2={arc.turn.to.y}
            >
              <stop className="arc-ink-second" offset={arc.turn.at - 0.04} />
              <stop className="arc-ink-first" offset={arc.turn.at + 0.04} />
            </linearGradient>
            <path data-curve="" d={arc.curve} stroke={`url("#${inksId}")`} />
          </svg>
          {arc.outlines.map(({ text, style }) => (
            <div
              key={style.top}
              className="arc-outline palindrome-text"
              data-text={text}
              style={style}
            />
          ))}
          <svg>
            <path className="arc-ink-second" d={arc.first} />
            <path className="arc-ink-first" d={arc.second} />
          </svg>
        </Fragment>
      )}
    </div>
  );
}
