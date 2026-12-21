// A one-time handoff from the tab that lost a save race to the copy it just
// created: the new document's editor shows an explanatory strip while the
// notice is pending, then clears it (on dismiss or when the editor unmounts).
// Per tab (module state); a reload loses it, which is fine for a one-time
// notice.
const pending = new Set<string>();

export const markForkNotice = (docId: string): void => {
  pending.add(docId);
};

export const hasForkNotice = (docId: string): boolean => pending.has(docId);

export const clearForkNotice = (docId: string): void => {
  pending.delete(docId);
};
