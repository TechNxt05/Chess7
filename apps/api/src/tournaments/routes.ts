import crypto from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { Server } from "socket.io";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { ChessVariant } from "@chess7/chess-engine";
import { db } from "../db/index.js";
import { tournamentGames, tournamentPlayers, tournaments } from "../db/schema.js";
import { parseSettings, type GameService, type SeatInput } from "../game/service.js";
import { loadRating, ratingCategory } from "../game/store.js";
import { getAuthUser } from "../lib/auth.js";
import { clampInt, clientIp, createRateLimiter, str } from "../lib/http.js";
import { safeOn } from "../lib/socketSafe.js";
import type { Presence } from "../presence.js";
import { pairRound, roundCount, type TournamentFormat } from "./pairing.js";

interface Player {
  id: string;
  userId: string | null;
  /** Only used when the server runs without a database. */
  guestId: string | null;
  name: string;
  score: number;
  wins: number;
}
interface Game {
  id: string;
  round: number;
  gameId: string | null;
  whitePlayerId: string;
  blackPlayerId: string | null;
  result: string;
}
interface Tournament {
  id: string;
  name: string;
  format: TournamentFormat;
  variant: ChessVariant;
  baseSeconds: number;
  incrementSeconds: number;
  rounds: number;
  status: "UPCOMING" | "LIVE" | "COMPLETED";
  createdBy: string | null;
  createdAt: Date;
  players: Player[];
  games: Game[];
  /** Serializes changes so two results arriving together cannot start a round twice. */
  lock: Promise<unknown>;
}

const FORMATS: readonly TournamentFormat[] = ["SWISS", "ARENA", "ROUND_ROBIN"];
const MAX_PLAYERS = 64;

export async function ensureTournamentGamesTableExist(): Promise<void> {
  if (!db) return;
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS tournament_games (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tournament_id uuid NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
        round integer NOT NULL,
        game_id text,
        white_player_id uuid NOT NULL,
        black_player_id uuid,
        result text NOT NULL DEFAULT '*'
      );
      CREATE INDEX IF NOT EXISTS tournament_games_tournament_idx ON tournament_games (tournament_id);
    `);
  } catch (err) {
    console.warn("[tournaments] ensureTournamentGamesTableExist:", err instanceof Error ? err.message : err);
  }
}

export function registerTournamentRoutes(
  app: FastifyInstance,
  io: Server,
  service: GameService,
  presence: Presence
): { resume: () => Promise<void> } {
  const cache = new Map<string, Tournament>();
  const loading = new Map<string, Promise<Tournament | null>>();
  const limiter = createRateLimiter(20, 10 * 60_000);

  // ---------------------------------------------------------------- loading

  async function hydrate(rows: Array<typeof tournaments.$inferSelect>): Promise<Tournament[]> {
    if (!db || rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const [players, games] = await Promise.all([
      db.select().from(tournamentPlayers).where(inArray(tournamentPlayers.tournamentId, ids)),
      db.select().from(tournamentGames).where(inArray(tournamentGames.tournamentId, ids)).orderBy(asc(tournamentGames.round)),
    ]);
    return rows.map((r) => {
      const existing = cache.get(r.id);
      if (existing) return existing;
      const t: Tournament = {
        ...r,
        format: FORMATS.includes(r.format as TournamentFormat) ? (r.format as TournamentFormat) : "SWISS",
        variant: r.variant as ChessVariant,
        status: r.status as Tournament["status"],
        players: players.filter((p) => p.tournamentId === r.id).map((p) => ({ ...p, name: p.playerName, guestId: null })),
        games: games.filter((g) => g.tournamentId === r.id),
        lock: Promise.resolve(),
      };
      cache.set(r.id, t);
      return t;
    });
  }

  async function find(id: string): Promise<Tournament | null> {
    const hit = cache.get(id);
    if (hit || !db) return hit ?? null;
    const pending = loading.get(id);
    if (pending) return pending;
    const p = db
      .select()
      .from(tournaments)
      .where(eq(tournaments.id, id))
      .then(hydrate)
      .then((list) => list[0] ?? null)
      .finally(() => loading.delete(id));
    loading.set(id, p);
    return p;
  }

  function locked<T>(t: Tournament, fn: () => Promise<T>): Promise<T> {
    const run = t.lock.then(fn, fn);
    t.lock = run.catch(() => undefined);
    return run;
  }

  // ---------------------------------------------------------------- views

  function view(t: Tournament) {
    const byId = new Map(t.players.map((p) => [p.id, p]));
    const rank = [...t.players].sort((a, b) => b.score - a.score || b.wins - a.wins || a.name.localeCompare(b.name));
    return {
      id: t.id,
      name: t.name,
      format: t.format,
      variant: t.variant,
      baseSeconds: t.baseSeconds,
      incrementSeconds: t.incrementSeconds,
      rounds: t.status === "UPCOMING" ? t.rounds : roundCount(t.format, t.rounds, t.players.length),
      round: Math.max(0, ...t.games.map((g) => g.round)),
      status: t.status,
      createdBy: t.createdBy,
      createdAt: t.createdAt,
      playerCount: t.players.length,
      players: rank.map((p) => ({ name: p.name, userId: p.userId, score: p.score, wins: p.wins })),
      games: t.games.map((g) => ({
        round: g.round,
        gameId: g.gameId,
        white: byId.get(g.whitePlayerId)?.name ?? "?",
        black: g.blackPlayerId ? byId.get(g.blackPlayerId)?.name ?? "?" : null,
        result: g.result,
      })),
    };
  }

  const announce = (t: Tournament) => io.to("tournaments").emit("tournament:update", { tournament: view(t) });

  // ---------------------------------------------------------------- running

  async function startRound(t: Tournament, round: number): Promise<void> {
    const pairs = pairRound(t.format, round, t.players, t.games);
    const byId = new Map(t.players.map((p) => [p.id, p]));
    const settings = parseSettings({
      variant: t.variant,
      baseSeconds: t.baseSeconds,
      incrementSeconds: t.incrementSeconds,
    });
    if ("error" in settings) throw new Error(settings.error);
    const seat = async (p: Player): Promise<SeatInput> => ({
      id: p.userId,
      guestId: p.guestId,
      name: p.name,
      rating: p.userId ? await loadRating(p.userId, ratingCategory(settings)).catch(() => undefined) : undefined,
    });
    const created: Game[] = [];
    for (const pair of pairs) {
      const white = byId.get(pair.white)!;
      const black = pair.black ? byId.get(pair.black)! : null;
      const base = { id: crypto.randomUUID(), round, whitePlayerId: white.id, blackPlayerId: black?.id ?? null };
      if (!black) {
        created.push({ ...base, gameId: null, result: "1-0" });
        continue;
      }
      const room = service.createGame(
        settings,
        { white: await seat(white), black: await seat(black) },
        { tournamentId: t.id }
      );
      created.push({ ...base, gameId: room.state.id, result: "*" });
    }
    t.games.push(...created);
    recount(t);
    if (db && created.length > 0) {
      await db.insert(tournamentGames).values(created.map((g) => ({ ...g, tournamentId: t.id })));
      await savePlayers(t);
    }
    for (const g of created) {
      if (!g.gameId) continue;
      for (const [pid, color] of [[g.whitePlayerId, "w"], [g.blackPlayerId!, "b"]] as const) {
        const userId = byId.get(pid)?.userId;
        if (userId) {
          presence.emitToUser(userId, "tournament:pairing", {
            tournamentId: t.id,
            tournamentName: t.name,
            round,
            gameId: g.gameId,
            color,
          });
        }
      }
    }
    announce(t);
  }

  /** Scores are always derived from the results, so replaying a result can never count it twice. */
  function recount(t: Tournament) {
    for (const p of t.players) {
      p.score = 0;
      p.wins = 0;
      for (const g of t.games) {
        const mine = g.whitePlayerId === p.id ? "1-0" : g.blackPlayerId === p.id ? "0-1" : null;
        if (!mine) continue;
        if (g.result === mine) {
          p.score += 1;
          if (g.blackPlayerId) p.wins += 1;
        } else if (g.result === "1/2-1/2") p.score += 0.5;
      }
    }
  }

  async function savePlayers(t: Tournament) {
    if (!db) return;
    for (const p of t.players) {
      await db.update(tournamentPlayers).set({ score: p.score, wins: p.wins }).where(eq(tournamentPlayers.id, p.id));
    }
  }

  async function record(t: Tournament, gameId: string, result: string): Promise<void> {
    const game = t.games.find((g) => g.gameId === gameId);
    if (!game || game.result !== "*") return;
    game.result = result;
    recount(t);
    if (db) {
      await db.update(tournamentGames).set({ result }).where(eq(tournamentGames.id, game.id));
      await savePlayers(t);
    }
    await advance(t);
  }

  async function advance(t: Tournament): Promise<void> {
    const round = Math.max(0, ...t.games.map((g) => g.round));
    if (t.status !== "LIVE" || t.games.some((g) => g.result === "*")) {
      announce(t);
      return;
    }
    if (round >= roundCount(t.format, t.rounds, t.players.length)) {
      t.status = "COMPLETED";
      if (db) await db.update(tournaments).set({ status: "COMPLETED" }).where(eq(tournaments.id, t.id));
      announce(t);
      return;
    }
    await startRound(t, round + 1);
  }

  /** An aborted game counts for nobody. */
  const scoreOf = (status: string, result: string) => (status === "COMPLETED" ? result : "0-0");

  service.onFinished(async (room) => {
    if (!room.tournamentId) return;
    const t = await find(room.tournamentId);
    if (t) await locked(t, () => record(t, room.state.id, scoreOf(room.state.status, room.state.result)));
  });

  /** After a restart: pick up results that finished meanwhile and carry on with the round. */
  async function resume() {
    if (!db) return;
    const live = await hydrate(await db.select().from(tournaments).where(eq(tournaments.status, "LIVE")));
    for (const t of live) {
      await locked(t, async () => {
        for (const g of t.games.filter((x) => x.result === "*" && x.gameId)) {
          const room = await service.getRoom(g.gameId!);
          if (!room) await record(t, g.gameId!, "0-0");
          else if (room.state.status !== "LIVE") {
            await record(t, g.gameId!, scoreOf(room.state.status, room.state.result));
          }
        }
        await advance(t);
      });
    }
  }

  // ---------------------------------------------------------------- HTTP

  app.get("/api/tournaments", async () => {
    const list = db
      ? await hydrate(await db.select().from(tournaments).orderBy(desc(tournaments.createdAt)).limit(20))
      : [...cache.values()].reverse().slice(0, 20);
    return { tournaments: list.map(view) };
  });

  app.get("/api/tournaments/:id", async (req, reply) => {
    const t = await find((req.params as { id: string }).id);
    return t ? { tournament: view(t) } : reply.code(404).send({ error: "Tournament not found" });
  });

  app.post("/api/tournaments", async (req, reply) => {
    const auth = getAuthUser(req);
    if (db && !auth) return reply.code(401).send({ error: "Sign in to host a tournament" });
    if (!limiter.allow(auth?.userId ?? clientIp(req))) {
      return reply.code(429).send({ error: "Too many tournaments created. Please wait a few minutes." });
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const settings = parseSettings({
      variant: body.variant,
      baseSeconds: body.baseSeconds,
      incrementSeconds: body.incrementSeconds,
    });
    if ("error" in settings) return reply.code(400).send(settings);
    const values = {
      name: str(body.name, 60) || "Chess7 Arena",
      format: FORMATS.includes(body.format as TournamentFormat) ? (body.format as TournamentFormat) : "SWISS",
      variant: settings.variant,
      baseSeconds: settings.baseSeconds,
      incrementSeconds: settings.incrementSeconds,
      rounds: clampInt(body.rounds, 1, 15, 5),
      createdBy: auth?.userId ?? null,
    };
    let row = { id: crypto.randomUUID() as string, createdAt: new Date() };
    if (db) row = (await db.insert(tournaments).values(values).returning())[0]!;
    const t: Tournament = {
      ...values,
      id: row.id,
      createdAt: row.createdAt,
      status: "UPCOMING",
      players: [],
      games: [],
      lock: Promise.resolve(),
    };
    cache.set(t.id, t);
    announce(t);
    return { tournament: view(t) };
  });

  app.post("/api/tournaments/:id/join", async (req, reply) => {
    const auth = getAuthUser(req);
    if (db && !auth) return reply.code(401).send({ error: "Sign in to join a tournament" });
    const t = await find((req.params as { id: string }).id);
    if (!t) return reply.code(404).send({ error: "Tournament not found" });
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = auth?.username || str(body.playerName, 24) || "Player";
    const guestId = auth ? null : str(body.guestId, 80) || `name:${name.toLowerCase()}`;
    return locked(t, async () => {
      const already = t.players.some((p) => (auth ? p.userId === auth.userId : p.guestId === guestId));
      if (already) return { ok: true, tournament: view(t) };
      if (t.status !== "UPCOMING") return reply.code(409).send({ error: "This tournament has already started" });
      if (t.players.length >= MAX_PLAYERS) return reply.code(409).send({ error: "This tournament is full" });
      const player: Player = { id: crypto.randomUUID(), userId: auth?.userId ?? null, guestId, name, score: 0, wins: 0 };
      if (db) {
        await db.insert(tournamentPlayers).values({
          id: player.id,
          tournamentId: t.id,
          userId: player.userId,
          playerName: name,
        });
      }
      t.players.push(player);
      announce(t);
      return { ok: true, tournament: view(t) };
    });
  });

  app.post("/api/tournaments/:id/leave", async (req, reply) => {
    const auth = getAuthUser(req);
    const t = await find((req.params as { id: string }).id);
    if (!auth || !t) return reply.code(auth ? 404 : 401).send({ error: auth ? "Tournament not found" : "Sign in first" });
    return locked(t, async () => {
      if (t.status !== "UPCOMING") return reply.code(409).send({ error: "This tournament has already started" });
      t.players = t.players.filter((p) => p.userId !== auth.userId);
      if (db) {
        await db
          .delete(tournamentPlayers)
          .where(and(eq(tournamentPlayers.tournamentId, t.id), eq(tournamentPlayers.userId, auth.userId)));
      }
      announce(t);
      return { ok: true, tournament: view(t) };
    });
  });

  app.post("/api/tournaments/:id/start", async (req, reply) => {
    const auth = getAuthUser(req);
    const t = await find((req.params as { id: string }).id);
    if (!t) return reply.code(404).send({ error: "Tournament not found" });
    // Older tournaments have no host on record, so any entrant may start those.
    const allowed = t.createdBy
      ? t.createdBy === auth?.userId
      : !db || t.players.some((p) => p.userId && p.userId === auth?.userId);
    if (!allowed) return reply.code(403).send({ error: "Only the host can start this tournament" });
    return locked(t, async () => {
      if (t.status !== "UPCOMING") return reply.code(409).send({ error: "This tournament has already started" });
      if (t.players.length < 2) return reply.code(409).send({ error: "At least 2 players are needed" });
      t.status = "LIVE";
      if (db) await db.update(tournaments).set({ status: "LIVE" }).where(eq(tournaments.id, t.id));
      await startRound(t, 1);
      return { ok: true, tournament: view(t) };
    });
  });

  io.on("connection", (socket) => {
    safeOn(socket, "tournaments:watch", () => void socket.join("tournaments"));
    safeOn(socket, "tournaments:unwatch", () => void socket.leave("tournaments"));
  });

  return { resume };
}
