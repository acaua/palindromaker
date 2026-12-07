// A browser storage estimate in the UI language's number format. Decimal
// units (1000) match how browsers report quota and how people read "MB".
const UNITS = ["B", "KB", "MB", "GB", "TB"] as const;

export const formatBytes = (bytes: number, locale: string): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(0)} B`;
  }
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1000)), UNITS.length - 1);
  const value = bytes / 1000 ** exponent;
  const formatted = new Intl.NumberFormat(locale, {
    maximumFractionDigits: exponent === 0 ? 0 : 1,
  }).format(value);
  return `${formatted} ${UNITS[exponent]}`;
};
