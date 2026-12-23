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
