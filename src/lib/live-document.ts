// The one document currently mounted as an editable document, shared by the
// route shell and the header. Kept outside React so the document page can
// mark itself live from its async resolution without a state-in-effect, and
// the header can subscribe through useLiveDocumentId. A missing or deleted
// document is never live, so the brand can still go home.
let liveId: string | null = null;
const listeners = new Set<() => void>();

export const liveDocumentId = (): string | null => liveId;

export const setLiveDocumentId = (id: string | null): void => {
  const next = id ?? null;
  if (next === liveId) return;
  liveId = next;
  for (const listener of listeners) listener();
};

export const subscribeLiveDocument = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
