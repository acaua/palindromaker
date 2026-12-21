import type { Presence } from "@/lib/tab-presence";

// A controllable presence for component tests: `heldElsewhere` stands for
// another tab's claim, `mine` tracks this tab's own claims (so a release can
// be observed), and `claim` fails while another tab holds the document.
// Claims are ref-counted like the real in-tab registry, so concurrent or
// StrictMode double claims behave the same: `mine` stays set until the last
// release.
export interface FakePresence extends Presence {
  heldElsewhere: Set<string>;
  mine: Set<string>;
  holdElsewhere: (docId: string) => void;
  releaseElsewhere: (docId: string) => void;
}

export const fakePresence = (initial: readonly string[] = []): FakePresence => {
  const heldElsewhere = new Set(initial);
  const counts = new Map<string, number>();
  const mine = new Set<string>();
  return {
    heldElsewhere,
    mine,
    holdElsewhere: (docId) => {
      heldElsewhere.add(docId);
    },
    releaseElsewhere: (docId) => {
      heldElsewhere.delete(docId);
    },
    claim: async (docId) => {
      if (heldElsewhere.has(docId)) return null;
      counts.set(docId, (counts.get(docId) ?? 0) + 1);
      mine.add(docId);
      let done = false;
      return () => {
        if (done) return;
        done = true;
        const remaining = (counts.get(docId) ?? 0) - 1;
        if (remaining > 0) {
          counts.set(docId, remaining);
          return;
        }
        counts.delete(docId);
        mine.delete(docId);
      };
    },
    isLiveElsewhere: async (docId) => heldElsewhere.has(docId),
  };
};
