// the app's one clipboard touchpoint, shaped like persistence.ts's
// localStorageOrNull: reading navigator.clipboard can throw (blocked
// permissions, insecure context) and writeText can reject, so callers go
// through here and a failed copy never breaks the interaction
export type TextWriter = { writeText: (text: string) => Promise<void> };

export const clipboardOrNull = (): TextWriter | null => {
  try {
    if (typeof navigator === "undefined") return null;
    return navigator.clipboard ?? null;
  } catch {
    return null;
  }
};

// best effort like every storage write: true when the text landed
export const copyText = async (writer: TextWriter | null, text: string): Promise<boolean> => {
  if (!writer) return false;
  try {
    await writer.writeText(text);
    return true;
  } catch {
    return false;
  }
};

// The image half of the same touchpoint. ClipboardItem and
// navigator.clipboard.write are feature-detected because both are absent in
// older browsers and in the test DOM; a secure context is required too.
export type ImageWriter = {
  write: (items: ClipboardItem[]) => Promise<void>;
};

export const imageClipboardOrNull = (): ImageWriter | null => {
  try {
    if (typeof navigator === "undefined" || typeof ClipboardItem === "undefined") return null;
    if (typeof window !== "undefined" && window.isSecureContext === false) return null;
    const clipboard = navigator.clipboard;
    if (!clipboard || typeof clipboard.write !== "function") return null;
    return clipboard as unknown as ImageWriter;
  } catch {
    return null;
  }
};

// same contract as copyText: a blocked or rejected image copy is reported as
// false, never thrown, so the dialog can offer the download instead
export const copyImage = async (
  writer: ImageWriter | null,
  blob: Blob,
  Item?: typeof ClipboardItem,
): Promise<boolean> => {
  if (!writer) return false;
  // resolved here, not as a default parameter: touching the global would
  // throw in a browser without ClipboardItem even when the caller already
  // knows the clipboard is unavailable
  const ItemCtor = Item ?? (typeof ClipboardItem === "undefined" ? null : ClipboardItem);
  if (!ItemCtor) return false;
  try {
    await writer.write([new ItemCtor({ [blob.type]: blob })]);
    return true;
  } catch {
    return false;
  }
};
