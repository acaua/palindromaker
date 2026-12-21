// The reader's "Edit this" round-trip and the library's local Read. A shared
// link has no source; `from` carries a document id back to the launcher, and
// `doc` opens a local document directly in the reader (no share-length cap).
// A pasted share link has neither, and a stale/unknown id is treated the same
// way: fall back to the friendly empty card or create from the fragment.
const MAX_ID_LENGTH = 200;

const readParam = (search: string, name: string): string | null => {
  const value = new URLSearchParams(search).get(name);
  if (!value || value.length > MAX_ID_LENGTH) return null;
  return value;
};

const HANDLE = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

// `by` is the Bluesky author of a palindrome opened in the editor, so the new
// document starts out titled with the credit. Anything but a handle is ignored.
export const readByParam = (search: string): string | null => {
  const handle = readParam(search, "by");
  return handle !== null && HANDLE.test(handle) ? handle : null;
};

const asParam = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

export const validateHomeSearch = (
  search: Record<string, unknown>,
): { from?: string; by?: string } => ({
  from: asParam(search.from),
  by: asParam(search.by),
});

export const readFromParam = (search: string): string | null => readParam(search, "from");
export const readDocParam = (search: string): string | null => readParam(search, "doc");
