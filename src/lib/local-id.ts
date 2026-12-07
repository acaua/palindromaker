// One id source for the local document model; crypto.randomUUID is missing in
// some test DOMs, so the fallback keeps writes working there too.
export const localId = (): string => {
  const value = typeof crypto === "undefined" ? undefined : crypto;
  if (value && typeof value.randomUUID === "function") return value.randomUUID();
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
};
