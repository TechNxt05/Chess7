import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { closeDb, pool } from "./index.js";

const FOLDER = fileURLToPath(new URL("../../drizzle", import.meta.url));
/** Any fixed number: servers starting together take turns on it. */
const LOCK_ID = 7_007_007;

async function migrateOnce(): Promise<void> {
  const client = await pool!.connect();
  try {
    await client.query("select pg_advisory_lock($1)", [LOCK_ID]);
    try {
      await migrate(drizzle(client), { migrationsFolder: FOLDER });
    } finally {
      await client.query("select pg_advisory_unlock($1)", [LOCK_ID]).catch(() => undefined);
    }
  } finally {
    client.release();
  }
}

/** Brings the database up to date with apps/api/drizzle. Does nothing when there is no database. */
export async function runMigrations(attempts = 5): Promise<void> {
  if (!pool) return;
  for (let attempt = 1; ; attempt++) {
    try {
      return await migrateOnce();
    } catch (err) {
      // A SQL error will not go away by itself; an unreachable database often does.
      const code = (err as { code?: string }).code ?? "";
      const sqlError = /^[0-9A-Z]{5}$/.test(code) && !/^(08|53|57)/.test(code);
      if (sqlError || attempt >= attempts) throw err;
      console.warn(`[db] migration attempt ${attempt} failed, trying again:`, err instanceof Error ? err.message : err);
      await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
    }
  }
}

if (process.argv.includes("--run")) {
  await runMigrations();
  console.log(pool ? "Database is up to date." : "DATABASE_URL is not set.");
  await closeDb();
}
