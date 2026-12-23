import type { FastifyInstance, FastifyRequest } from "fastify";
import { sql, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";

/** Case-insensitive equality. Unlike ILIKE, `%` and `_` in user input are not wildcards. */
export function equalsIgnoreCase(column: PgColumn, value: string): SQL {
  return sql`lower(${column}) = lower(${value})`;
}

export function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

/** Trimmed, length-capped string, or "" for anything that is not a string. */
export function str(value: unknown, max = 200): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/** Finite integer clamped to a range, or the fallback. */
export function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" ? value : Number.NaN;
  return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
}

/** Real client address behind the Render/Cloudflare proxies. */
export function clientIp(req: FastifyRequest): string {
  const cf = req.headers["cf-connecting-ip"];
  if (typeof cf === "string" && cf) return cf;
  const fwd = req.headers["x-forwarded-for"];
  const first = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(",")[0]?.trim();
  return first || req.ip;
}

export interface RateLimiter {
  /** Records one hit and returns true while the key is within its limit. */
  allow(key: string): boolean;
  /** True when the key has already used up its limit (does not record a hit). */
  isBlocked(key: string): boolean;
  reset(key: string): void;
}

export function createRateLimiter(max: number, windowMs: number): RateLimiter {
  const hits = new Map<string, { count: number; resetAt: number }>();
  const current = (key: string) => {
    const now = Date.now();
    const entry = hits.get(key);
    if (entry && entry.resetAt > now) return entry;
    if (hits.size > 5000) for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
    const fresh = { count: 0, resetAt: now + windowMs };
    hits.set(key, fresh);
    return fresh;
  };
  return {
    allow(key) {
      const e = current(key);
      e.count += 1;
      return e.count <= max;
    },
    isBlocked: (key) => current(key).count >= max,
    reset: (key) => void hits.delete(key),
  };
}

export function installHttpDefaults(app: FastifyInstance): void {
  // Browsers and the mobile app send `Content-Type: application/json` on DELETE/POST calls that
  // have no body. Fastify rejects those with a 400 by default, so treat "" as "no body".
  app.removeContentTypeParser("application/json");
  app.addContentTypeParser("application/json", { parseAs: "string" }, (_req, body, done) => {
    const text = String(body).trim();
    if (!text) return done(null, undefined);
    try {
      done(null, JSON.parse(text));
    } catch {
      done(Object.assign(new Error("Request body is not valid JSON"), { statusCode: 400 }), undefined);
    }
  });

  app.setErrorHandler((err: Error & { statusCode?: number; code?: string }, req, reply) => {
    // Malformed ids reach Postgres as invalid uuid text (22P02): that is a bad request, not a crash.
    const status = err.code === "22P02" ? 400 : err.statusCode ?? 500;
    if (status >= 500) req.log.error(err);
    return reply.code(status).send({
      error: status >= 500 ? "Something went wrong on our side. Please try again." : err.code === "22P02" ? "Invalid id" : err.message,
    });
  });
}
