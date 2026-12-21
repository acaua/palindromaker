// Per-document presence: which tab is editing a document right now. A tab
// claims an exclusive Web Lock for the document it shows; another tab that
// opens the same document sees the claim and offers a copy instead of editing
// the same record. The claim is advisory: the revision compare-and-write is
// what actually stops a stale save from overwriting a newer one, and a
// colliding save forks into a copy. Web Locks is secure-context only
// (HTTPS or localhost); where it is absent this module is a no-op and the
// fork is the only guard.
//
// The lock is released when the callback's promise settles, so claiming keeps
// a pending promise alive until the returned release runs. Requests from the
// same execution context queue like any other, which is why the claimed ids
// are tracked here: a tab must recognise its own lock instead of failing on
// it, a concurrent claim for the same id waits for the first one, and a claim
// made right after a release waits for the browser to process that release.

export type ReleaseClaim = () => void;

export interface Presence {
  // Resolves with the release for this claim when this tab holds the
  // document (or already did), or null when another live tab holds it.
  // Without Web Locks the claim always succeeds with a no-op release.
  claim: (docId: string) => Promise<ReleaseClaim | null>;
  // True when some other live tab holds the document, not this one.
  isLiveElsewhere: (docId: string) => Promise<boolean>;
}

export const DOC_LOCK_PREFIX = "palindromaker:doc:";
export const docLockName = (docId: string): string => `${DOC_LOCK_PREFIX}${docId}`;

const NO_PRESENCE: Presence = {
  claim: async () => () => {},
  isLiveElsewhere: async () => false,
};

interface HeldLock {
  count: number;
  releaseLock: () => void;
  // settles when the browser has finished releasing this lock
  done: Promise<void>;
}

export const presenceFor = (locks: LockManager | null | undefined): Presence => {
  if (!locks) return NO_PRESENCE;
  const held = new Map<string, HeldLock>();
  const pending = new Map<string, Promise<ReleaseClaim | null>>();
  const releasing = new Map<string, Promise<void>>();

  const releaseHandle = (docId: string): ReleaseClaim => {
    let used = false;
    return () => {
      if (used) return;
      used = true;
      const entry = held.get(docId);
      if (!entry) return;
      entry.count -= 1;
      if (entry.count > 0) return;
      held.delete(docId);
      entry.releaseLock();
      const closing = entry.done.finally(() => {
        if (releasing.get(docId) === closing) releasing.delete(docId);
      });
      releasing.set(docId, closing);
    };
  };

  const requestLock = (docId: string): Promise<ReleaseClaim | null> => {
    const name = docLockName(docId);
    return new Promise((resolve) => {
      let resolveLock: (() => void) | null = null;
      const heldUntil = new Promise<void>((done) => {
        resolveLock = done;
      });
      let settled = false;
      const settle = (value: ReleaseClaim | null) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      let markDone!: () => void;
      const done = new Promise<void>((resolved) => {
        markDone = resolved;
      });
      let request: Promise<unknown>;
      try {
        request = locks.request(name, { ifAvailable: true }, async (lock) => {
          if (!lock) {
            settle(null);
            return;
          }
          held.set(docId, {
            count: 1,
            releaseLock: () => {
              resolveLock?.();
            },
            done,
          });
          settle(releaseHandle(docId));
          await heldUntil;
        });
      } catch {
        settle(null);
        markDone();
        return;
      }
      void request.then(
        () => markDone(),
        () => {
          settle(null);
          markDone();
        },
      );
    });
  };

  const claim = (docId: string): Promise<ReleaseClaim | null> => {
    const existing = held.get(docId);
    if (existing) {
      existing.count += 1;
      return Promise.resolve(releaseHandle(docId));
    }
    const closing = releasing.get(docId);
    if (closing) return closing.then(() => claim(docId));
    const inflight = pending.get(docId);
    if (inflight) {
      // a claim for the same document is still being granted; wait for it,
      // then look again — it may have succeeded, failed, or already been
      // released by a cleanup that ran before it resolved
      return inflight.then(() => claim(docId));
    }
    const request: Promise<ReleaseClaim | null> = requestLock(docId).then((release) => {
      if (pending.get(docId) === request) pending.delete(docId);
      return release;
    });
    pending.set(docId, request);
    return request;
  };

  const isLiveElsewhere = async (docId: string): Promise<boolean> => {
    if (held.has(docId)) return false;
    if (typeof locks.query !== "function") return false;
    try {
      const snapshot = await locks.query();
      const name = docLockName(docId);
      return snapshot.held?.some((lock) => lock.name === name) ?? false;
    } catch {
      return false;
    }
  };

  return { claim, isLiveElsewhere };
};

export const browserPresence = (): Presence => {
  if (typeof navigator === "undefined") return NO_PRESENCE;
  return presenceFor(navigator.locks ?? null);
};
