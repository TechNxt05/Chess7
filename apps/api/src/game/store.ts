import { eq, inArray, sql } from "drizzle-orm";
import { updateGlicko2, type Chess7GameState } from "@chess7/chess-engine";
import { db, type Tx } from "../db/index.js";
import { games, ratings, users } from "../db/schema.js";
import { computeLevelFromXp } from "../lib/xp.js";
import type { LiveGameRoom, RatingChange } from "./types.js";

/** Server-only data kept beside the state so a restart can restore seats. Never sent to clients. */
interface ServerMeta {
  whiteGuestId?: string | null;
  blackGuestId?: string | null;
  isRated?: boolean;
  tournamentId?: string | null;
}
type StoredState = Chess7GameState & { _server?: ServerMeta };
type GameRow = typeof games.$inferSelect;

export function splitStoredState(json: unknown): { state: Chess7GameState | null; meta: ServerMeta } {
  if (!json || typeof json !== "object") return { state: null, meta: {} };
  const { _server, ...state } = json as StoredState;
  return { state: state as Chess7GameState, meta: _server ?? {} };
}

export function ratingCategory(s: Pick<Chess7GameState, "variant" | "baseSeconds" | "incrementSeconds">): string {
  if (s.variant !== "standard") return s.variant.toUpperCase();
  if (s.baseSeconds < 180) return "BULLET";
  if (s.baseSeconds < 600) return "BLITZ";
  return s.baseSeconds < 1800 ? "RAPID" : "CLASSICAL";
}

export async function loadGameRow(id: string): Promise<GameRow | null> {
  if (!db) return null;
  const [row] = await db.select().from(games).where(eq(games.id, id)).limit(1);
  return row ?? null;
}

export async function loadRating(userId: string, category: string): Promise<number> {
  if (!db) return 1200;
  const rows = await db.select().from(ratings).where(eq(ratings.userId, userId));
  return rows.find((r) => r.category === category)?.rating ?? 1200;
}

function rowValues(room: LiveGameRoom) {
  const s = room.state;
  const stored: StoredState = {
    ...s,
    _server: {
      whiteGuestId: room.whiteGuestId ?? null,
      blackGuestId: room.blackGuestId ?? null,
      isRated: room.isRated,
      tournamentId: room.tournamentId ?? null,
    },
  };
  return {
    whiteId: room.whiteId ?? null,
    blackId: room.blackId ?? null,
    whiteName: s.whiteName,
    blackName: s.blackName,
    isRated: isRatedGame(room),
    status: s.status,
    result: s.result,
    resultReason: s.resultReason,
    openingEco: s.openingEco ?? null,
    openingName: s.openingName ?? null,
    stateJson: stored as unknown as Record<string, unknown>,
  };
}

export function isRatedGame(room: LiveGameRoom): boolean {
  return Boolean(room.isRated && room.whiteId && room.blackId && room.whiteId !== room.blackId);
}

async function upsertGame(tx: Tx | NonNullable<typeof db>, room: LiveGameRoom, now: Date) {
  const s = room.state;
  const values = rowValues(room);
  await tx
    .insert(games)
    .values({
      id: s.id,
      variant: s.variant,
      baseSeconds: s.baseSeconds,
      incrementSeconds: s.incrementSeconds,
      inviteCode: room.inviteCode ?? null,
      liveAnalysisEnabled: Boolean(s.liveAnalysisEnabled),
      ...values,
      updatedAt: now,
    })
    .onConflictDoUpdate({ target: games.id, set: { ...values, updatedAt: now } });
}

async function settleRatings(tx: Tx, room: LiveGameRoom): Promise<RatingChange | null> {
  const res = room.state.result;
  if (res === "*") return null;
  const whiteScore = res === "1-0" ? 1 : res === "0-1" ? 0 : 0.5;
  const moveBonus = room.state.moves.length >= 20 ? 10 : 0;
  const xpFor = (score: number) => (score === 1 ? 50 : score === 0.5 ? 25 : 15) + moveBonus;

  // Lock both players in a fixed order so two games finishing together cannot deadlock.
  const ids = [room.whiteId, room.blackId].filter((x): x is string => Boolean(x)).sort();
  if (ids.length === 0) return null;
  const locked = await tx.select().from(users).where(inArray(users.id, ids)).orderBy(users.id).for("update");
  for (const u of locked) {
    const xp = u.xp + xpFor(u.id === room.whiteId ? whiteScore : 1 - whiteScore);
    await tx.update(users).set({ xp, level: computeLevelFromXp(xp) }).where(eq(users.id, u.id));
  }
  if (!isRatedGame(room)) return null;

  const category = ratingCategory(room.state);
  const ensure = async (userId: string) => {
    const rows = await tx.select().from(ratings).where(eq(ratings.userId, userId));
    const found = rows.find((r) => r.category === category);
    if (found) return found;
    const [created] = await tx.insert(ratings).values({ userId, category }).returning();
    return created!;
  };
  const white = await ensure(room.whiteId!);
  const black = await ensure(room.blackId!);
  const save = async (row: typeof white, opp: typeof white, score: number) => {
    const next = updateGlicko2(row, opp, score as 0 | 0.5 | 1);
    await tx
      .update(ratings)
      .set({
        rating: next.rating,
        rd: next.rd,
        volatility: next.volatility,
        gamesPlayed: row.gamesPlayed + 1,
        wins: row.wins + (score === 1 ? 1 : 0),
        losses: row.losses + (score === 0 ? 1 : 0),
        draws: row.draws + (score === 0.5 ? 1 : 0),
      })
      .where(eq(ratings.id, row.id));
    return { before: row.rating, after: next.rating };
  };
  return {
    category,
    w: await save(white, black, whiteScore),
    b: await save(black, white, 1 - whiteScore),
  };
}

/**
 * Writes the room. The first COMPLETED write also settles ratings and XP in the same transaction,
 * guarded by the stored status, so a result counts exactly once even after a retry or restart.
 */
async function writeRoom(room: LiveGameRoom): Promise<RatingChange | null> {
  if (!db) return null;
  const now = new Date();
  if (room.state.status !== "COMPLETED") {
    await upsertGame(db, room, now);
    return null;
  }
  return db.transaction(async (tx) => {
    const [prev] = await tx
      .select({ status: games.status })
      .from(games)
      .where(eq(games.id, room.state.id))
      .for("update");
    await upsertGame(tx, room, now);
    return prev?.status === "COMPLETED" ? null : settleRatings(tx, room);
  });
}

/**
 * One writer per room: saves never overlap or land out of order, bursts collapse into the newest
 * state, and temporary database errors are retried.
 */
export function saveRoom(
  room: LiveGameRoom,
  onRated?: (change: RatingChange) => void
): Promise<void> {
  if (!db) return Promise.resolve();
  room.dirty = true;
  room.saving ??= (async () => {
    let failures = 0;
    while (room.dirty) {
      room.dirty = false;
      try {
        const change = await writeRoom(room);
        failures = 0;
        if (change) onRated?.(change);
      } catch (err) {
        room.dirty = true;
        failures += 1;
        const code = (err as { code?: string }).code;
        console.error(`[games] saving ${room.state.id} failed (try ${failures}):`, err instanceof Error ? err.message : err);
        if (code === "23503") {
          // The account no longer exists: keep the game, drop the dangling reference.
          const ids = [room.whiteId, room.blackId].filter((x): x is string => Boolean(x));
          const found = ids.length
            ? await db!.select({ id: users.id }).from(users).where(inArray(users.id, ids)).catch(() => null)
            : [];
          if (found) {
            const known = new Set(found.map((u) => u.id));
            if (room.whiteId && !known.has(room.whiteId)) room.whiteId = null;
            if (room.blackId && !known.has(room.blackId)) room.blackId = null;
          }
        }
        if (failures >= 6) return; // the periodic sweep tries again
        await new Promise((r) => setTimeout(r, Math.min(8000, 250 * 2 ** failures)));
      }
    }
  })().finally(() => {
    room.saving = null;
  });
  return room.saving;
}

export async function loadRecentLiveRows(maxAgeHours: number): Promise<GameRow[]> {
  if (!db) return [];
  return db
    .select()
    .from(games)
    .where(sql`${games.status} = 'LIVE' and ${games.updatedAt} > now() - make_interval(hours => ${maxAgeHours})`);
}
