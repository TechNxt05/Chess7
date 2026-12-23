import { API_BASE } from "@/lib/api";

const sent = new Set<string>();

/** Tells the server about a crash. Only the page path is sent, never links, codes or game data. */
export function reportError(error: Error & { digest?: string }): void {
  const key = `${error.name}:${error.message}`;
  if (sent.has(key)) return;
  sent.add(key);
  void fetch(`${API_BASE}/api/client-errors`, {
    method: "POST",
    keepalive: true,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: error.name,
      message: error.message,
      digest: error.digest,
      stack: error.stack?.split("\n").slice(0, 8).join("\n"),
      path: window.location.pathname,
    }),
  }).catch(() => undefined);
}

/** After a deploy an open tab may ask for files that no longer exist. Loading the page again fixes it. */
export function reloadIfOutdated(error: Error): boolean {
  if (error.name !== "ChunkLoadError" && !/Loading (CSS )?chunk .* failed/i.test(error.message)) return false;
  try {
    const last = Number(sessionStorage.getItem("chess7_reloaded_at")) || 0;
    if (Date.now() - last < 60_000) return false;
    sessionStorage.setItem("chess7_reloaded_at", String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}
