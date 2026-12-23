import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema.js";

const connectionString = process.env.DATABASE_URL;

function sslFor(url: string) {
  const host = (() => {
    try {
      return new URL(url).hostname;
    } catch {
      return "";
    }
  })();
  if (host === "localhost" || host === "127.0.0.1") return false;
  // Neon serves publicly trusted certificates, so verify them. Other hosts may be self-signed.
  return { rejectUnauthorized: host.endsWith(".neon.tech") };
}

export const pool = connectionString
  ? new Pool({
      connectionString,
      ssl: sslFor(connectionString),
      max: Number(process.env.DB_POOL_MAX) || 10,
    })
  : null;

// Neon closes idle connections. Without a listener that 'error' event would end the process.
pool?.on("error", (err) => console.warn("[db] idle connection dropped:", err.message));

export const db = pool ? drizzle(pool, { schema }) : null;
export type Db = NonNullable<typeof db>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export const closeDb = async () => void (await pool?.end());
