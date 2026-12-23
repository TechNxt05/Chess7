import type { FastifyInstance } from "fastify";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { personalPuzzles } from "../db/schema.js";
import { getAuthUser } from "../lib/auth.js";

export async function ensurePersonalPuzzlesTableExist(): Promise<void> {
  if (!db) return;
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS personal_puzzles (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        source_game_id text,
        source_label text NOT NULL,
        ply integer NOT NULL DEFAULT 0,
        title text NOT NULL,
        theme text NOT NULL DEFAULT 'tactic',
        difficulty text NOT NULL DEFAULT 'INTERMEDIATE',
        rating integer NOT NULL DEFAULT 1400,
        fen text NOT NULL,
        played_san text NOT NULL,
        solution_uci jsonb NOT NULL,
        solution_san jsonb NOT NULL,
        eval_gap_cp integer NOT NULL DEFAULT 0,
        explanation text NOT NULL,
        attempts integer NOT NULL DEFAULT 0,
        solved_count integer NOT NULL DEFAULT 0,
        last_solved_at timestamp,
        created_at timestamp NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS personal_puzzles_user_idx ON personal_puzzles (user_id);
      CREATE INDEX IF NOT EXISTS personal_puzzles_user_fen_idx ON personal_puzzles (user_id, fen);
    `);
  } catch (err) {
    console.warn("[puzzles] ensurePersonalPuzzlesTableExist:", err instanceof Error ? err.message : err);
  }
}

interface IncomingPersonalPuzzle {
  sourceGameId?: string | null;
  sourceLabel: string;
  ply: number;
  title: string;
  theme: string;
  difficulty: string;
  rating: number;
  fen: string;
  playedSan: string;
  solutionUci: string[];
  solutionSan: string[];
  evalGapCp: number;
  explanation: string;
}

export async function registerPersonalPuzzleRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/puzzles/personal", async (req, reply) => {
    const auth = getAuthUser(req);
    if (!auth) return reply.code(401).send({ error: "Login required" });
    if (!db) return { puzzles: [] };

    const rows = await db
      .select()
      .from(personalPuzzles)
      .where(eq(personalPuzzles.userId, auth.userId))
      .orderBy(desc(personalPuzzles.createdAt))
      .limit(200);

    return { puzzles: rows };
  });

  app.post("/api/puzzles/personal", async (req, reply) => {
    const auth = getAuthUser(req);
    if (!auth) return reply.code(401).send({ error: "Login required" });
    if (!db) return reply.code(503).send({ error: "Database unavailable" });

    const body = (req.body ?? {}) as { puzzles?: IncomingPersonalPuzzle[] } | IncomingPersonalPuzzle;
    const list: IncomingPersonalPuzzle[] = Array.isArray((body as { puzzles?: IncomingPersonalPuzzle[] }).puzzles)
      ? (body as { puzzles: IncomingPersonalPuzzle[] }).puzzles
      : [body as IncomingPersonalPuzzle];

    if (list.length > 100) return reply.code(400).send({ error: "Save at most 100 puzzles at a time" });

    const inserted: unknown[] = [];
    let skipped = 0;

    for (const p of list) {
      if (!p || typeof p.fen !== "string" || !p.fen || !Array.isArray(p.solutionUci) || p.solutionUci.length === 0) {
        skipped++;
        continue;
      }

      const existing = await db
        .select({ id: personalPuzzles.id })
        .from(personalPuzzles)
        .where(and(eq(personalPuzzles.userId, auth.userId), eq(personalPuzzles.fen, p.fen)))
        .limit(1);

      if (existing.length > 0) {
        skipped++;
        continue;
      }

      const [row] = await db
        .insert(personalPuzzles)
        .values({
          userId: auth.userId,
          sourceGameId: p.sourceGameId ?? null,
          sourceLabel: p.sourceLabel || "Personal Game",
          ply: Number.isFinite(p.ply) ? p.ply : 0,
          title: p.title || "Missed Tactical Shot",
          theme: p.theme || "tactic",
          difficulty: p.difficulty || "INTERMEDIATE",
          rating: Math.max(600, Math.min(2600, Math.round(p.rating || 1400))),
          fen: p.fen,
          playedSan: p.playedSan || "?",
          solutionUci: p.solutionUci,
          solutionSan: Array.isArray(p.solutionSan) ? p.solutionSan : [],
          evalGapCp: Math.round(p.evalGapCp || 0),
          explanation: p.explanation || "Play the winning Stockfish continuation.",
        })
        .returning();

      inserted.push(row);
    }

    return { insertedCount: inserted.length, skipped, puzzles: inserted };
  });

  app.post("/api/puzzles/personal/:id/attempt", async (req, reply) => {
    const auth = getAuthUser(req);
    if (!auth) return reply.code(401).send({ error: "Login required" });
    if (!db) return reply.code(503).send({ error: "Database unavailable" });

    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { solved?: boolean };
    const solved = Boolean(body.solved);

    const [existing] = await db
      .select()
      .from(personalPuzzles)
      .where(and(eq(personalPuzzles.id, id), eq(personalPuzzles.userId, auth.userId)))
      .limit(1);

    if (!existing) return reply.code(404).send({ error: "Personal puzzle not found" });

    const [updated] = await db
      .update(personalPuzzles)
      .set({
        attempts: existing.attempts + 1,
        solvedCount: solved ? existing.solvedCount + 1 : existing.solvedCount,
        lastSolvedAt: solved ? new Date() : existing.lastSolvedAt,
      })
      .where(eq(personalPuzzles.id, id))
      .returning();

    return { puzzle: updated };
  });

  app.delete("/api/puzzles/personal/:id", async (req, reply) => {
    const auth = getAuthUser(req);
    if (!auth) return reply.code(401).send({ error: "Login required" });
    if (!db) return reply.code(503).send({ error: "Database unavailable" });

    const { id } = req.params as { id: string };
    await db
      .delete(personalPuzzles)
      .where(and(eq(personalPuzzles.id, id), eq(personalPuzzles.userId, auth.userId)));

    return { ok: true };
  });
}
