// The document index lives in localStorage, where a same-tab write does not
// fire a storage event. The library needs to hear about writes that finish
// after it mounted (a pending document's rename, an import), so the store
// notifies its listeners and use-documents re-reads the index.
type Listener = () => void;

const indexListeners = new Set<Listener>();

export const onIndexChanged = (listener: Listener): (() => void) => {
  indexListeners.add(listener);
  return () => {
    indexListeners.delete(listener);
  };
};

export const notifyIndexChanged = (): void => {
  for (const listener of indexListeners) listener();
};
