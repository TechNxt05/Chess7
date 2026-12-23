import type { FastifyInstance } from "fastify";
import { and, asc, desc, eq, gte, ilike, lte, or, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import {
  puzzleAttempts,
  puzzles,
  puzzleRushRuns,
  puzzleUserStats,
  ratings,
} from "../db/schema.js";
import { getAuthUser } from "../lib/auth.js";
import { str } from "../lib/http.js";
import { CURATED_PUZZLES } from "./curatedSeed.js";
import {
  PUZZLE_THEME_CATALOG,
  computePuzzleRatingUpdate,
  rankLeaderboardEntries,
  type PuzzleDifficulty,
  type PuzzleRushMode,
} from "./puzzleLogic.js";

const VALID_MODES = new Set<PuzzleRushMode>(["RUSH_3M", "RUSH_5M", "SURVIVAL", "SPEEDRUN"]);

export async function registerPuzzleRoutes(app: FastifyInstance): Promise<void> {
  // GET /api/puzzles — Paginated, server-filtered puzzle library
  app.get("/api/puzzles", async (req) => {
    const q = req.query as {
      page?: string;
      limit?: string;
      theme?: string;
      difficulty?: PuzzleDifficulty;
      minRating?: string;
      maxRating?: string;
      search?: string;
    };
    const page = Math.max(1, Number(q.page) || 1);
    const limit = Math.max(1, Math.min(50, Number(q.limit) || 20));
    const offset = (page - 1) * limit;
    const theme = q.theme?.trim() || "";
    const difficulty = q.difficulty?.trim() || "";
    const minRating = q.minRating ? Number(q.minRating) : null;
    const maxRating = q.maxRating ? Number(q.maxRating) : null;
    const search = q.search?.trim() || "";

    if (!db) {
      let filtered = CURATED_PUZZLES.filter((p) => {
        if (theme && p.primaryTheme !== theme && !p.themes.includes(theme)) return false;
        if (difficulty && p.difficulty !== difficulty) return false;
        if (minRating !== null && p.rating < minRating) return false;
        if (maxRating !== null && p.rating > maxRating) return false;
        if (search && !p.title.toLowerCase().includes(search.toLowerCase())) return false;
        return true;
      });
      const total = filtered.length;
      const items = filtered.slice(offset, offset + limit);
      return {
        puzzles: items,
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        themes: PUZZLE_THEME_CATALOG,
      };
    }

    const conditions = [];
    if (theme) {
      conditions.push(
        or(
          eq(puzzles.primaryTheme, theme),
          sql`${puzzles.themes} @> ${JSON.stringify([theme])}::jsonb`
        )
      );
    }
    if (difficulty) conditions.push(eq(puzzles.difficulty, difficulty));
    if (minRating !== null && !Number.isNaN(minRating)) conditions.push(gte(puzzles.rating, minRating));
    if (maxRating !== null && !Number.isNaN(maxRating)) conditions.push(lte(puzzles.rating, maxRating));
    if (search) conditions.push(ilike(puzzles.title, `%${search}%`));

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(puzzles)
      .where(whereClause);

    const rows = await db
      .select()
      .from(puzzles)
      .where(whereClause)
      .orderBy(asc(puzzles.rating), asc(puzzles.id))
      .limit(limit)
      .offset(offset);

    return {
      puzzles: rows,
      total: count,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(count / limit)),
      themes: PUZZLE_THEME_CATALOG,
    };
  });

  // GET /api/puzzles/rush-deck — Ascending rating deck for Rush / Survival / Speedrun
  app.get("/api/puzzles/rush-deck", async (req) => {
    const q = req.query as { theme?: string; difficulty?: PuzzleDifficulty; limit?: string };
    const limit = Math.max(10, Math.min(60, Number(q.limit) || 50));
    const theme = q.theme?.trim() || "";
    const difficulty = q.difficulty?.trim() || "";

    if (!db) {
      const filtered = CURATED_PUZZLES.filter((p) => {
        if (theme && p.primaryTheme !== theme && !p.themes.includes(theme)) return false;
        if (difficulty && p.difficulty !== difficulty) return false;
        return true;
      });
      const deck = filtered.sort(() => Math.random() - 0.5).slice(0, limit);
      return { puzzles: deck.sort((a, b) => a.rating - b.rating) };
    }

    const conditions = [];
    if (theme) {
      conditions.push(
        or(
          eq(puzzles.primaryTheme, theme),
          sql`${puzzles.themes} @> ${JSON.stringify([theme])}::jsonb`
        )
      );
    }
    if (difficulty) conditions.push(eq(puzzles.difficulty, difficulty));
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const rows = await db
      .select()
      .from(puzzles)
      .where(whereClause)
      .orderBy(sql`random()`)
      .limit(limit);

    // A fresh random deck each run, still going from easy to hard.
    return { puzzles: rows.sort((a, b) => a.rating - b.rating) };
  });

  // GET /api/puzzles/stats — Authenticated user's puzzle stats & personal records
  app.get("/api/puzzles/stats", async (req, reply) => {
    const auth = getAuthUser(req);
    if (!auth) return reply.code(401).send({ error: "Login required" });
    if (!db) {
      return {
        rating: 1200,
        currentStreak: 0,
        bestStreak: 0,
        totalSolved: 0,
        totalAttempted: 0,
        bestRush3m: 0,
        bestRush5m: 0,
        bestSurvival: 0,
        bestSpeedrun: 0,
      };
    }

    const [stats] = await db
      .select()
      .from(puzzleUserStats)
      .where(eq(puzzleUserStats.userId, auth.userId));

    if (!stats) {
      return {
        rating: 1200,
        currentStreak: 0,
        bestStreak: 0,
        totalSolved: 0,
        totalAttempted: 0,
        bestRush3m: 0,
        bestRush5m: 0,
        bestSurvival: 0,
        bestSpeedrun: 0,
      };
    }
    return stats;
  });

  // POST /api/puzzles/:id/attempt — Record puzzle solve/fail & update Elo rating + streak
  app.post("/api/puzzles/:id/attempt", async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { solved?: boolean; attempts?: number; timeMs?: number };
    const solved = Boolean(body.solved);
    const attempts = Math.max(1, Number(body.attempts) || 1);
    const timeMs = Math.max(0, Number(body.timeMs) || 0);

    const auth = getAuthUser(req);
    if (!db) {
      const p = CURATED_PUZZLES.find((x) => x.id === id);
      const upd = computePuzzleRatingUpdate(1200, p?.rating ?? 1200, solved);
      return {
        ratingBefore: 1200,
        ratingAfter: upd.newRating,
        delta: upd.delta,
        currentStreak: solved ? 1 : 0,
        bestStreak: solved ? 1 : 0,
        totalSolved: solved ? 1 : 0,
      };
    }

    const [puzzleRow] = await db.select().from(puzzles).where(eq(puzzles.id, id));
    if (!puzzleRow) return reply.code(404).send({ error: "Puzzle not found" });

    if (!auth) {
      const upd = computePuzzleRatingUpdate(1200, puzzleRow.rating, solved);
      return {
        ratingBefore: 1200,
        ratingAfter: upd.newRating,
        delta: upd.delta,
        currentStreak: solved ? 1 : 0,
        bestStreak: solved ? 1 : 0,
        totalSolved: solved ? 1 : 0,
      };
    }

    const [existing] = await db
      .select()
      .from(puzzleUserStats)
      .where(eq(puzzleUserStats.userId, auth.userId));

    const [seen] = await db
      .select({ id: puzzleAttempts.id })
      .from(puzzleAttempts)
      .where(and(eq(puzzleAttempts.userId, auth.userId), eq(puzzleAttempts.puzzleId, id)))
      .limit(1);
    const ratingBefore = existing?.rating ?? 1200;
    // Only the first try is rated. Otherwise replaying a known puzzle would raise the rating forever.
    const upd = seen
      ? { newRating: ratingBefore, delta: 0 }
      : computePuzzleRatingUpdate(ratingBefore, puzzleRow.rating, solved);
    const nextStreak = solved ? (existing?.currentStreak ?? 0) + 1 : 0;
    const nextBestStreak = Math.max(existing?.bestStreak ?? 0, nextStreak);
    const nextTotalSolved = (existing?.totalSolved ?? 0) + (solved ? 1 : 0);
    const nextTotalAttempted = (existing?.totalAttempted ?? 0) + 1;

    await db.insert(puzzleAttempts).values({
      userId: auth.userId,
      puzzleId: id,
      solved,
      attempts,
      timeMs,
      ratingBefore,
      ratingAfter: upd.newRating,
    });

    if (!existing) {
      await db.insert(puzzleUserStats).values({
        userId: auth.userId,
        rating: upd.newRating,
        currentStreak: nextStreak,
        bestStreak: nextBestStreak,
        totalSolved: nextTotalSolved,
        totalAttempted: nextTotalAttempted,
      });
    } else {
      await db
        .update(puzzleUserStats)
        .set({
          rating: upd.newRating,
          currentStreak: nextStreak,
          bestStreak: nextBestStreak,
          totalSolved: nextTotalSolved,
          totalAttempted: nextTotalAttempted,
          updatedAt: new Date(),
        })
        .where(eq(puzzleUserStats.userId, auth.userId));
    }

    // Keep the PUZZLE row in the ratings table in step, creating it on the first attempt.
    const synced = await db
      .update(ratings)
      .set({
        rating: upd.newRating,
        gamesPlayed: nextTotalAttempted,
        wins: nextTotalSolved,
      })
      .where(and(eq(ratings.userId, auth.userId), eq(ratings.category, "PUZZLE")))
      .returning({ id: ratings.id });
    if (synced.length === 0) {
      await db.insert(ratings).values({
        userId: auth.userId,
        category: "PUZZLE",
        rating: upd.newRating,
        gamesPlayed: nextTotalAttempted,
        wins: nextTotalSolved,
      });
    }

    return {
      ratingBefore,
      ratingAfter: upd.newRating,
      delta: upd.delta,
      currentStreak: nextStreak,
      bestStreak: nextBestStreak,
      totalSolved: nextTotalSolved,
    };
  });

  // POST /api/puzzles/rush/finish — Persist Rush / Survival / Speedrun score & personal bests
  app.post("/api/puzzles/rush/finish", async (req, reply) => {
    const body = (req.body ?? {}) as {
      mode?: PuzzleRushMode;
      score?: number;
      bestStreak?: number;
      strikes?: number;
      durationMs?: number;
      highestPuzzleRating?: number;
      playerName?: string;
    };
    const mode = body.mode;
    if (!mode || !VALID_MODES.has(mode)) {
      return reply.code(400).send({ error: "Invalid puzzle rush mode" });
    }
    const score = Math.max(0, Math.floor(Number(body.score) || 0));
    const bestStreak = Math.max(0, Math.floor(Number(body.bestStreak) || 0));
    const strikes = Math.max(0, Math.floor(Number(body.strikes) || 0));
    const durationMs = Math.max(0, Math.floor(Number(body.durationMs) || 0));
    const highestPuzzleRating = Math.max(400, Math.floor(Number(body.highestPuzzleRating) || 1200));

    // Nobody solves a puzzle in under 0.4s on average, so such a score did not come from the game.
    if (score > 500 || score * 400 > durationMs) {
      return reply.code(400).send({ error: "That score does not match the time played" });
    }

    const auth = getAuthUser(req);
    const playerName = auth?.username || str(body.playerName, 24) || "Guest";

    if (!db) {
      return { ok: true, score, mode, playerName, isNewBest: false };
    }

    await db.insert(puzzleRushRuns).values({
      userId: auth?.userId ?? null,
      playerName,
      mode,
      score,
      bestStreak,
      strikes,
      durationMs,
      highestPuzzleRating,
    });

    let isNewBest = false;
    if (auth) {
      const [existing] = await db
        .select()
        .from(puzzleUserStats)
        .where(eq(puzzleUserStats.userId, auth.userId));

      const curBest =
        mode === "RUSH_3M"
          ? existing?.bestRush3m ?? 0
          : mode === "RUSH_5M"
            ? existing?.bestRush5m ?? 0
            : mode === "SURVIVAL"
              ? existing?.bestSurvival ?? 0
              : existing?.bestSpeedrun ?? 0;

      isNewBest = score > curBest;
      const patch =
        mode === "RUSH_3M"
          ? { bestRush3m: Math.max(curBest, score) }
          : mode === "RUSH_5M"
            ? { bestRush5m: Math.max(curBest, score) }
            : mode === "SURVIVAL"
              ? { bestSurvival: Math.max(curBest, score) }
              : { bestSpeedrun: Math.max(curBest, score) };

      if (!existing) {
        await db.insert(puzzleUserStats).values({
          userId: auth.userId,
          ...patch,
        });
      } else {
        await db
          .update(puzzleUserStats)
          .set({ ...patch, updatedAt: new Date() })
          .where(eq(puzzleUserStats.userId, auth.userId));
      }
    }

    return { ok: true, score, mode, playerName, isNewBest };
  });

  // GET /api/puzzles/leaderboard — Mode-filtered global leaderboard
  app.get("/api/puzzles/leaderboard", async (req) => {
    const q = req.query as { mode?: PuzzleRushMode; limit?: string };
    const mode = q.mode && VALID_MODES.has(q.mode) ? q.mode : "RUSH_3M";
    const limit = Math.max(1, Math.min(50, Number(q.limit) || 20));

    if (!db) {
      return { mode, entries: [] };
    }

    const rows = await db
      .select()
      .from(puzzleRushRuns)
      .where(eq(puzzleRushRuns.mode, mode))
      .orderBy(
        desc(puzzleRushRuns.score),
        desc(puzzleRushRuns.bestStreak),
        asc(puzzleRushRuns.durationMs)
      )
      .limit(limit);

    return {
      mode,
      entries: rankLeaderboardEntries(
        rows.map((r) => ({
          id: r.id,
          playerName: r.playerName,
          mode: r.mode as PuzzleRushMode,
          score: r.score,
          bestStreak: r.bestStreak,
          strikes: r.strikes,
          durationMs: r.durationMs,
          highestPuzzleRating: r.highestPuzzleRating,
          createdAt: r.createdAt,
        }))
      ),
    };
  });
}
