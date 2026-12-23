import { eq, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { teamGames } from "../db/schema.js";

export async function loadTeamGame(by: { id?: string; code?: string }, kind: string) {
  if (!db) return null;
  const [row] = await db
    .select()
    .from(teamGames)
    .where(by.id ? eq(teamGames.id, by.id) : eq(teamGames.inviteCode, by.code ?? ""))
    .limit(1);
  return row && row.kind === kind ? row.stateJson : null;
}

/** Returns a saver that keeps at most one write in flight per room and always stores the newest state. */
export function createTeamSaver(kind: string) {
  const pending = new Map<string, Promise<void>>();
  const dirty = new Set<string>();
  return function save(room: { id: string; inviteCode: string; status: string }): Promise<void> {
    const database = db;
    if (!database) return Promise.resolve();
    dirty.add(room.id);
    const running = pending.get(room.id);
    if (running) return running;
    const p = (async () => {
      let failures = 0;
      while (dirty.has(room.id) && failures < 5) {
        dirty.delete(room.id);
        try {
          const set = {
            status: room.status,
            stateJson: JSON.parse(JSON.stringify(room)) as Record<string, unknown>,
            updatedAt: new Date(),
          };
          await database
            .insert(teamGames)
            .values({ id: room.id, kind, inviteCode: room.inviteCode, ...set })
            .onConflictDoUpdate({ target: teamGames.id, set });
          failures = 0;
        } catch (err) {
          failures += 1;
          dirty.add(room.id);
          console.error(`[team] saving ${room.id} failed:`, err instanceof Error ? err.message : err);
          await new Promise((r) => setTimeout(r, 300 * 2 ** failures));
        }
      }
    })().finally(() => pending.delete(room.id));
    pending.set(room.id, p);
    return p;
  };
}
