// Network Information API (`navigator.connection`) is not in lib.dom, and
// `saveData` is the one field that matters here: when the browser asks sites
// to spare data, the finder waits for an interaction instead of preloading a
// multi-megabyte dictionary.
interface NetworkInformation {
  saveData?: boolean;
}

export interface NavigatorLike {
  connection?: NetworkInformation;
}

export const prefersReducedData = (
  nav: NavigatorLike | undefined = typeof navigator === "undefined"
    ? undefined
    : (navigator as NavigatorLike),
): boolean => nav?.connection?.saveData === true;
