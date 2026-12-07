// The reader's "Edit this" round-trip. `/p?from=<id>#t=...` is reached from
// the library's Read action; carrying the source id back through `/` lets the
// launcher open that document instead of creating a duplicate from the
// fragment. A pasted share link has no `from`, and a stale or unknown id is
// treated the same way: create a new document from the text.
const MAX_ID_LENGTH = 200;

export const readFromParam = (search: string): string | null => {
  const value = new URLSearchParams(search).get("from");
  if (!value || value.length > MAX_ID_LENGTH) return null;
  return value;
};
