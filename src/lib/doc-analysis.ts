import type { Node as ProseMirrorNode } from "@tiptap/pm/model";

import { normalizedUnits } from "@/lib/check-palindrome";
import { buildLetterSpace } from "@/lib/letter-space";
import type { LetterSpace } from "@/lib/letter-space";

// A document seen the way the palindrome checker sees it: one normalized
// text, with every index mapped back to the document position it came from,
// and the reading in letter space (each letter's coordinate is its document
// position).
//
// Normalization happens per character so text indexes always line up with
// `positions`, even for decomposed input ("e" + combining mark). Some
// characters have no document position of their own: the "\n" separators
// between blocks, and the extra characters a normalization expands into.
export interface DocAnalysis {
  // normalized text, index-aligned with positions
  text: string;
  // the document's original text, blocks joined with "\n" (what getText
  // returns with a newline separator) — for callers that post it verbatim
  raw: string;
  // text index -> document position
  positions: Array<number | undefined>;
  // document position -> text index
  posToIndex: Map<number, number>;
  // the reading in letter space; each letter's `at` is a document position
  reading: LetterSpace;
}

const analyze = (doc: ProseMirrorNode): DocAnalysis => {
  let text = "";
  let raw = "";
  const positions: Array<number | undefined> = [];
  const posToIndex = new Map<number, number>();
  let isFirstBlock = true;

  const push = (char: string, pos: number | undefined) => {
    if (pos !== undefined) posToIndex.set(pos, text.length);
    text += char;
    // a code point can occupy two UTF-16 units (an astral letter); only the
    // first unit keeps the source position
    for (let index = 0; index < char.length; index++) {
      positions.push(index === 0 ? pos : undefined);
    }
  };

  doc.descendants((node, pos) => {
    // only text blocks hold content that needs separating; a wrapping block
    // (blockquote, list item) must not add a separator of its own
    if (node.isTextblock) {
      if (!isFirstBlock) {
        push("\n", undefined);
        raw += "\n";
      }
      isFirstBlock = false;
    } else if (node.isText && node.text) {
      raw += node.text;
      for (const { offset, units } of normalizedUnits(node.text)) {
        // a character the checker never sees (e.g. a bare combining mark)
        // normalizes to nothing and contributes no text and no position;
        // normalization can expand one character into several code points,
        // and only the first keeps the document position
        let first = true;
        for (const unit of units) {
          push(unit, first ? pos + offset : undefined);
          first = false;
        }
      }
    }
  });

  return {
    text,
    raw,
    positions,
    posToIndex,
    reading: buildLetterSpace(text, (index) => positions[index]),
  };
};

// ProseMirror documents are immutable, so an analysis stays valid for as
// long as the node it describes. Memoizing on the node keeps the highlight
// and mirror-editing plugins from analyzing the same document twice on the
// same keystroke, without either having to know about the other; entries
// disappear with the documents themselves.
const analyses = new WeakMap<ProseMirrorNode, DocAnalysis>();

export const analyzeDoc = (doc: ProseMirrorNode): DocAnalysis => {
  const cached = analyses.get(doc);
  if (cached) return cached;

  const analysis = analyze(doc);
  analyses.set(doc, analysis);
  return analysis;
};
