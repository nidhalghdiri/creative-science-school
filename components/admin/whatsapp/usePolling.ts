"use client";

import { useEffect, useRef } from "react";

/**
 * Runs `task` now and then every `ms`, one run at a time, pausing while the tab
 * is hidden. Changing `key` restarts it and marks the previous run as stale.
 */
export function usePolling(
  task: (isStale: () => boolean) => Promise<void>,
  ms: number,
  key: string,
) {
  const latest = useRef(task);
  useEffect(() => {
    latest.current = task;
  });

  useEffect(() => {
    let stale = false;
    let running = false;
    const run = async () => {
      if (running || document.hidden) return;
      running = true;
      try {
        await latest.current(() => stale);
      } catch {
        /* network hiccup: the next tick retries */
      } finally {
        running = false;
      }
    };
    run();
    const timer = setInterval(run, ms);
    document.addEventListener("visibilitychange", run);
    return () => {
      stale = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", run);
    };
  }, [ms, key]);
}
