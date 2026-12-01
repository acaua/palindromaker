import { useEffect, useState } from "react";

interface Episode {
  seconds: number;
  deadline: number | undefined;
  remaining: number;
}

// how many whole seconds are left: a deadline is absolute, a bare length is
// counted from now
const countFrom = (seconds: number, deadline: number | undefined): number =>
  deadline === undefined ? seconds : Math.max(0, Math.ceil((deadline - Date.now()) / 1000));

// Counts one throttle episode down. A new deadline (or length) is a new
// episode, so the countdown restarts instead of ticking from the previous
// one; callers no longer have to force a remount with a key.
export const useCountdown = (seconds: number, deadline?: number): number => {
  const [episode, setEpisode] = useState<Episode>(() => ({
    seconds,
    deadline,
    remaining: countFrom(seconds, deadline),
  }));

  // a prop changed: adopt it during render, before the old count can show
  let current = episode;
  if (episode.seconds !== seconds || episode.deadline !== deadline) {
    current = { seconds, deadline, remaining: countFrom(seconds, deadline) };
    setEpisode(current);
  }

  useEffect(() => {
    const timer = setInterval(() => {
      // zero is a stall, not a pulse: returning the same episode object
      // bails out of the re-render. A new episode still restarts the
      // countdown through the render-time adoption above, which this
      // bail-out must never swallow.
      setEpisode((previous) =>
        previous.remaining <= 0 ? previous : { ...previous, remaining: previous.remaining - 1 },
      );
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  return current.remaining;
};
