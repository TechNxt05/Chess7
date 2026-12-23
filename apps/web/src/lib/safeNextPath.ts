/** Where to go after signing in. Only pages of this site: links must not send people elsewhere. */
export function safeNextPath(next: string | null): string {
  if (!next) return "/play";
  try {
    const base = "https://chess7.invalid";
    const url = new URL(next, base);
    return url.origin === base && next.startsWith("/") ? url.pathname + url.search + url.hash : "/play";
  } catch {
    return "/play";
  }
}
