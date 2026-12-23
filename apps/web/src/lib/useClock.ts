"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Counts down smoothly from the last value the server sent. `sync` must change identity on every
 * server update; the time since that update is measured locally, so clock skew does not matter.
 */
export function useCountdown(sync: object | null, ms: number, running: boolean): number {
  const [left, setLeft] = useState(ms);
  const base = useRef({ ms, at: 0 });

  useEffect(() => {
    base.current = { ms, at: performance.now() };
    setLeft(ms);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sync, ms]);

  useEffect(() => {
    if (!running) return;
    const tick = () =>
      setLeft(Math.max(0, base.current.ms - (performance.now() - base.current.at)));
    const timer = setInterval(tick, 100);
    return () => clearInterval(timer);
  }, [running, sync, ms]);

  return left;
}

/** m:ss, with tenths in the last 20 seconds. */
export function formatClock(ms: number): string {
  const safe = Math.max(0, ms);
  if (safe > 0 && safe < 20_000) return `0:${(Math.floor(safe / 100) / 10).toFixed(1).padStart(4, "0")}`;
  const total = Math.ceil(safe / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}
