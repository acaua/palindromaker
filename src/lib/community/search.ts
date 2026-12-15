// /community?community=<n> — the selected archive entry. The raw value is
// kept so the page can distinguish "no selection" (undefined, show the list)
// from a malformed or unknown selection (show the friendly not-found state).
// The router parses a bare number as a number and leaves other strings raw.
const MAX_PARAM_LENGTH = 20;

export type CommunitySearch = { community?: string | number };

export const validateCommunitySearch = (search: Record<string, unknown>): CommunitySearch => {
  const value = search.community;
  if (typeof value === "number") {
    return Number.isFinite(value) ? { community: value } : {};
  }
  if (typeof value !== "string" || value.length === 0 || value.length > MAX_PARAM_LENGTH) {
    return {};
  }
  return { community: value };
};

export const communityNumberFromParam = (
  value: string | number | undefined,
): number | undefined => {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value > 0 ? value : undefined;
  }
  if (value === undefined || !/^[1-9]\d*$/.test(value)) return undefined;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : undefined;
};
