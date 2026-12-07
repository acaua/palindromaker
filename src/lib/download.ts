// Save a blob to a file through a temporary anchor: the one file-save
// touchpoint, shared by the share card and the archive backup. The anchor is
// appended because Firefox only clicks attached nodes; the object URL is
// revoked after the click has been handled.
export const downloadBlob = (blob: Blob, filename: string): void => {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};
