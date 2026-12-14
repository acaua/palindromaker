// The id in a `/d/<id>` pathname, without decoding: document ids are
// generated UUIDs, and decodeURIComponent can throw on a malformed segment a
// local/dev host lets through. A missing id or a nested path yields "".
export const documentIdFromPathname = (pathname: string): string => {
  if (!pathname.startsWith("/d/")) return "";
  return pathname.slice(3).split("/")[0] ?? "";
};
