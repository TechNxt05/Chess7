import type { FastifyInstance } from "fastify";
import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { buildGamePgn, type Chess7GameState } from "@chess7/chess-engine";
import { db } from "../db/index.js";
import { games, users } from "../db/schema.js";
import { getAuthUser } from "../lib/auth.js";
import { fetchExternalChessPgn, parseExternalChessUrl } from "../lib/externalImport.js";
import { clientIp, createRateLimiter, equalsIgnoreCase, str } from "../lib/http.js";
import { computeLevelFromXp } from "../lib/xp.js";
import { parseSettings, publicState, type GameService, type SeatInput } from "./service.js";
import { loadGameRow, splitStoredState } from "./store.js";

export function registerGameRoutes(app: FastifyInstance, service: GameService): void {
  const createLimiter = createRateLimiter(40, 10 * 60_000);
  const importLimiter = createRateLimiter(30, 10 * 60_000);

  app.post("/api/games/challenge", async (req, reply) => {
    const auth = getAuthUser(req);
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (!createLimiter.allow(auth?.userId ?? clientIp(req))) {
      return reply.code(429).send({ error: "Too many games created. Please wait a few minutes." });
    }
    const settings = parseSettings(body);
    if ("error" in settings) return reply.code(400).send(settings);

    const pref = body.color ?? body.colorPref;
    const color = pref === "w" || pref === "b" ? pref : Math.random() < 0.5 ? "w" : "b";
    const me: SeatInput = {
      id: auth?.userId ?? null,
      guestId: auth ? null : str(body.guestId, 80) || null,
      name: auth?.username || str(body.playerName, 24) || "Player 1",
    };
    const room = service.createGame(
      settings,
      { white: color === "w" ? me : null, black: color === "b" ? me : null },
      { inviteCode: service.newInviteCode() }
    );
    return {
      gameId: room.state.id,
      inviteCode: room.inviteCode,
      roomCode: room.inviteCode,
      creatorColor: color,
      liveAnalysisEnabled: settings.liveAnalysisEnabled,
      state: room.state,
    };
  });

  app.post("/api/games/join-code", async (req, reply) => {
    const body = (req.body ?? {}) as { roomCode?: string; inviteCode?: string };
    const code = str(body.roomCode ?? body.inviteCode, 20).toUpperCase();
    if (!code) return reply.code(400).send({ error: "Room code is required" });

    for (const room of service.rooms.values()) {
      if (room.inviteCode === code && room.state.status !== "ABORTED") {
        return {
          gameId: room.state.id,
          status: room.state.status,
          liveAnalysisEnabled: Boolean(room.state.liveAnalysisEnabled),
        };
      }
    }
    if (db) {
      const [row] = await db
        .select()
        .from(games)
        .where(and(equalsIgnoreCase(games.inviteCode, code), inArray(games.status, ["WAITING", "LIVE", "COMPLETED"])))
        .orderBy(desc(games.createdAt))
        .limit(1);
      if (row) {
        return { gameId: row.id, status: row.status, liveAnalysisEnabled: row.liveAnalysisEnabled };
      }
    }
    return reply.code(404).send({ error: "No active room found for that code" });
  });

  // Open challenges are private to whoever has the link, so only started games are listed.
  app.get("/api/games/recent", async () => {
    const summary = (s: Chess7GameState) => ({
      id: s.id,
      whiteName: s.whiteName,
      blackName: s.blackName,
      variant: s.variant,
      baseSeconds: s.baseSeconds,
      incrementSeconds: s.incrementSeconds,
      status: s.status,
      result: s.result,
      movesCount: s.moves?.length ?? 0,
    });
    const live = [...service.rooms.values()]
      .filter((r) => r.state.status === "LIVE" || r.state.status === "COMPLETED")
      .slice(-15)
      .reverse()
      .map((r) => summary(r.state));
    if (!db) return { games: live };
    const rows = await db
      .select()
      .from(games)
      .where(inArray(games.status, ["LIVE", "COMPLETED"]))
      .orderBy(desc(games.updatedAt))
      .limit(20);
    const seen = new Set(live.map((g) => g.id));
    const saved = rows.flatMap((r) => {
      const { state } = splitStoredState(r.stateJson);
      return seen.has(r.id) || !state ? [] : [{ ...summary(state), status: r.status, result: r.result }];
    });
    return { games: [...live, ...saved].slice(0, 20) };
  });

  app.get("/api/games/active", async (req) => {
    const auth = getAuthUser(req);
    const guestId = str((req.query as { guestId?: string }).guestId, 80) || null;
    const found = service.findActiveGame(auth?.userId ?? null, guestId);
    if (found) {
      const s = found.room.state;
      return {
        activeGame: {
          id: s.id,
          variant: s.variant,
          whiteName: s.whiteName,
          blackName: s.blackName,
          turn: s.turn,
          status: s.status,
          color: found.color,
        },
      };
    }
    if (db && auth) {
      const [row] = await db
        .select()
        .from(games)
        .where(
          and(
            eq(games.status, "LIVE"),
            or(eq(games.whiteId, auth.userId), eq(games.blackId, auth.userId)),
            sql`${games.updatedAt} > now() - interval '12 hours'`
          )
        )
        .orderBy(desc(games.updatedAt))
        .limit(1);
      // A game this server knows has ended may still be waiting for its final write.
      if (row && !service.rooms.has(row.id)) {
        return {
          activeGame: {
            id: row.id,
            variant: row.variant,
            whiteName: row.whiteName,
            blackName: row.blackName,
            turn: splitStoredState(row.stateJson).state?.turn ?? "w",
            status: row.status,
            color: row.whiteId === auth.userId ? "w" : "b",
          },
        };
      }
    }
    return { activeGame: null };
  });

  app.get("/api/games/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const room = service.rooms.get(id);
    if (room) {
      const state = publicState(room);
      return {
        state,
        game: state, // older mobile builds read this key
        chat: room.chat,
        inviteCode: room.inviteCode,
        spectatorCount: room.spectators.size,
        ratingChange: room.ratingChange,
      };
    }
    const row = await loadGameRow(id);
    const { state } = splitStoredState(row?.stateJson);
    if (!row || !state) return reply.code(404).send({ error: "Game not found" });
    return { state, game: state, chat: [], inviteCode: row.inviteCode, spectatorCount: 0, ratingChange: null };
  });

  app.post("/api/games/import", async (req, reply) => {
    const raw = str((req.body as { input?: string } | undefined)?.input, 2000);
    if (!raw) return reply.code(400).send({ error: "Provide a Chess.com, Lichess, or Chess7 URL." });
    if (!importLimiter.allow(clientIp(req))) {
      return reply.code(429).send({ error: "Too many imports. Please wait a few minutes." });
    }
    const target = parseExternalChessUrl(raw);
    if (!target) {
      return reply.code(400).send({
        error:
          "Unrecognized URL. Supported: chess.com/game/..., lichess.org/..., lichess.org/study/..., or chess7-one.vercel.app/game/...",
      });
    }
    if (target.provider === "chess7-game") {
      const state =
        service.rooms.get(target.gameId)?.state ??
        splitStoredState((await loadGameRow(target.gameId))?.stateJson).state;
      if (!state) return reply.code(404).send({ error: "Chess7 game not found." });
      return {
        source: "chess7",
        kind: "pgn",
        pgn: buildGamePgn(state),
        title: `${state.whiteName} vs ${state.blackName}`,
      };
    }
    try {
      return await fetchExternalChessPgn(target);
    } catch (err) {
      return reply.code(422).send({
        error: err instanceof Error ? err.message : "Failed to import external game.",
      });
    }
  });

  // Post-game accuracy, computed in the player's browser. Saved once per finished game, only by a
  // participant, and never with more classified moves than were actually played.
  app.post("/api/games/:id/analysis", async (req, reply) => {
    if (!db) return { ok: true, persisted: false };
    const { id } = req.params as { id: string };
    const auth = getAuthUser(req);
    const row = await loadGameRow(id);
    if (!row) return reply.code(404).send({ error: "Game not found" });
    if (!auth || (row.whiteId !== auth.userId && row.blackId !== auth.userId)) {
      return reply.code(403).send({ error: "Only the players can save this analysis" });
    }
    if (row.status !== "COMPLETED") return reply.code(409).send({ error: "The game is not finished" });

    const body = (req.body ?? {}) as Record<string, unknown>;
    const moves = splitStoredState(row.stateJson).state?.moves ?? [];
    const accuracy = (v: unknown) =>
      typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 0;
    const KEYS = ["BRILLIANT", "GREAT", "BEST", "INACCURACY", "MISTAKE", "BLUNDER"] as const;
    const counts = (v: unknown, color: "w" | "b") => {
      let left = moves.filter((m) => m.color === color).length;
      const src = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
      return Object.fromEntries(
        KEYS.map((k) => {
          const n = Math.min(left, Math.max(0, Math.floor(Number(src[k]) || 0)));
          left -= n;
          return [k, n];
        })
      ) as Record<(typeof KEYS)[number], number>;
    };
    const sides = [
      { uid: row.whiteId, acc: accuracy(body.whiteAccuracy), c: counts(body.whiteCounts, "w") },
      { uid: row.blackId, acc: accuracy(body.blackAccuracy), c: counts(body.blackCounts, "b") },
    ] as const;

    const saved = await db.transaction(async (tx) => {
      const claimed = await tx
        .update(games)
        .set({
          whiteAccuracy: sides[0].acc,
          blackAccuracy: sides[1].acc,
          whiteBestMoves: sides[0].c.BEST,
          blackBestMoves: sides[1].c.BEST,
          analysisJson: {
            whiteAccuracy: sides[0].acc,
            blackAccuracy: sides[1].acc,
            whiteCounts: sides[0].c,
            blackCounts: sides[1].c,
          },
        })
        .where(and(eq(games.id, id), sql`${games.analysisJson} is null`))
        .returning({ id: games.id });
      if (claimed.length === 0) return false;
      for (const s of [...sides].sort((a, b) => (a.uid ?? "").localeCompare(b.uid ?? ""))) {
        if (!s.uid) continue;
        const [u] = await tx.select().from(users).where(eq(users.id, s.uid)).for("update");
        if (!u) continue;
        const xp = u.xp + s.c.BRILLIANT * 10 + s.c.BEST * 2;
        await tx
          .update(users)
          .set({
            xp,
            level: computeLevelFromXp(xp),
            bestMoveCount: u.bestMoveCount + s.c.BEST,
            brilliantCount: u.brilliantCount + s.c.BRILLIANT,
            greatCount: u.greatCount + s.c.GREAT,
            inaccuracyCount: u.inaccuracyCount + s.c.INACCURACY,
            mistakeCount: u.mistakeCount + s.c.MISTAKE,
            blunderCount: u.blunderCount + s.c.BLUNDER,
            accuracySum: u.accuracySum + s.acc,
            accuracyGames: u.accuracyGames + (s.acc > 0 ? 1 : 0),
          })
          .where(eq(users.id, s.uid));
      }
      return true;
    });
    return saved ? { ok: true, persisted: true } : { ok: true, alreadySaved: true };
  });
}
