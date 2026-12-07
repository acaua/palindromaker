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

export const readFromParam = (search: string): string | null => readParam(search, "from");
export const readDocParam = (search: string): string | null => readParam(search, "doc");
