// A small, fast change preview for the history drawer: the common prefix and
// suffix are stripped, and the remaining old/new middles are what changed.
// It is not a full diff, but it makes a timeline of small edits scannable
// without quadratic work on long documents.
export interface TextChange {
  removed: string;
  added: string;
}

export const textChange = (older: string, newer: string): TextChange => {
  const before = Array.from(older);
  const after = Array.from(newer);
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) {
    start += 1;
  }
  let endBefore = before.length;
  let endAfter = after.length;
  while (endBefore > start && endAfter > start && before[endBefore - 1] === after[endAfter - 1]) {
    endBefore -= 1;
    endAfter -= 1;
  }
  return {
    removed: before.slice(start, endBefore).join(""),
    added: after.slice(start, endAfter).join(""),
  };
};

export const truncateChange = (value: string, max = 80): string => {
  const characters = Array.from(value);
  if (characters.length <= max) return value;
  return `${characters.slice(0, max - 1).join("")}…`;
};
