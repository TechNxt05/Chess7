import type { FastifyInstance } from "fastify";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { personalPuzzles } from "../db/schema.js";
import { getAuthUser } from "../lib/auth.js";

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
