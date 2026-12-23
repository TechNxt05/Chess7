import type { FastifyInstance } from "fastify";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { repertoireCards, repertoires } from "../db/schema.js";
import { getAuthUser } from "../lib/auth.js";
import { computeRepertoireStats, computeSm2Next } from "./sm2.js";
import { computeFsrsNext } from "./fsrs.js";

export interface RepertoireTreeNode {
  id: string;
  ply: number;
  moveNumber: number;
  color: "w" | "b";
  san: string;
  uci: string;
  fenAfter: string;
  parentId: string | null;
  children: string[];
}

export interface RepertoireTree {
  rootId: string;
  nodes: Record<string, RepertoireTreeNode>;
}

export function extractCardsFromTree(
  tree: RepertoireTree,
  side: "w" | "b"
): Array<{
  nodeId: string;
  fenBefore: string;
  expectedUci: string;
  expectedSan: string;
  lineLabel: string;
}> {
  const cards: Array<{
    nodeId: string;
    fenBefore: string;
    expectedUci: string;
    expectedSan: string;
    lineLabel: string;
  }> = [];

  const visited = new Set<string>();

  function dfs(nodeId: string, lineTokens: string[]) {
    if (visited.has(nodeId)) return;
    visited.add(nodeId);
    const node = tree.nodes[nodeId];
    if (!node) return;

    for (const childId of node.children) {
      const child = tree.nodes[childId];
      if (!child) continue;
      const moveTok = `${child.moveNumber}${child.color === "w" ? "." : "..."}${child.san}`;
      if (child.color === side) {
        cards.push({
          nodeId: child.id,
          fenBefore: node.fenAfter,
          expectedUci: child.uci,
          expectedSan: child.san,
          lineLabel: lineTokens.length > 0 ? lineTokens.slice(-6).join(" ") : "Starting Position",
        });
      }
      dfs(child.id, [...lineTokens, moveTok]);
    }
  }

  dfs(tree.rootId, []);
  return cards;
}

/**
 * Both algorithms share one column with different scales: SM-2 ease (higher is easier, about
 * 1.3-3.0) and FSRS difficulty (higher is harder, 1.3-9.5). Translate when a card changes sides.
 */
export function convertEase(
  value: number,
  card: { scheduler: string; repetitions: number; lapses: number },
  target: "FSRS" | "SM2"
): number {
  const isNew = card.repetitions === 0 && card.lapses === 0;
  if (isNew || card.scheduler === target) return value;
  return target === "SM2"
    ? Math.max(1.3, Math.min(3, 2.5 + (5 - value) * 0.2))
    : Math.max(1.3, Math.min(9.5, 5 - (value - 2.5) * 5));
}

export async function ensureRepertoireTablesExist(): Promise<void> {
  if (!db) return;
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS repertoires (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name text NOT NULL,
        side text NOT NULL,
        tree_json jsonb NOT NULL,
        pgn text NOT NULL,
        created_at timestamp NOT NULL DEFAULT now(),
        updated_at timestamp NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS repertoires_user_idx ON repertoires (user_id);

      CREATE TABLE IF NOT EXISTS repertoire_cards (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        repertoire_id uuid NOT NULL REFERENCES repertoires(id) ON DELETE CASCADE,
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        node_id text NOT NULL,
        fen_before text NOT NULL,
        expected_uci text NOT NULL,
        expected_san text NOT NULL,
        line_label text NOT NULL,
        repetitions integer NOT NULL DEFAULT 0,
        interval_days real NOT NULL DEFAULT 0,
        ease_factor real NOT NULL DEFAULT 2.5,
        lapses integer NOT NULL DEFAULT 0,
        last_correct boolean,
        due_at timestamp NOT NULL DEFAULT now(),
        last_reviewed_at timestamp
      );
      ALTER TABLE repertoire_cards ADD COLUMN IF NOT EXISTS scheduler text NOT NULL DEFAULT 'FSRS';
      CREATE INDEX IF NOT EXISTS repertoire_cards_rep_due_idx ON repertoire_cards (repertoire_id, due_at);
      CREATE INDEX IF NOT EXISTS repertoire_cards_user_idx ON repertoire_cards (user_id);
    `);
  } catch (err) {
    console.warn("[repertoires] ensureRepertoireTablesExist:", err instanceof Error ? err.message : err);
  }
}

export async function registerRepertoireRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/repertoires", async (req, reply) => {
    const auth = getAuthUser(req);
    if (!auth) return reply.code(401).send({ error: "Login required" });
    if (!db) return { repertoires: [] };

    const reps = await db
      .select()
      .from(repertoires)
      .where(eq(repertoires.userId, auth.userId))
      .orderBy(desc(repertoires.updatedAt));

    const allCards = await db
      .select()
      .from(repertoireCards)
      .where(eq(repertoireCards.userId, auth.userId));

    const enriched = reps.map((r) => {
      const cards = allCards.filter((c) => c.repertoireId === r.id);
      const stats = computeRepertoireStats(
        cards.map((c) => ({
          repetitions: c.repetitions,
          lapses: c.lapses,
          lastCorrect: c.lastCorrect,
          dueAt: c.dueAt,
        }))
      );
      return {
        id: r.id,
        name: r.name,
        side: r.side,
        pgn: r.pgn,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
        stats,
      };
    });

    return { repertoires: enriched };
  });

  app.post("/api/repertoires", async (req, reply) => {
    const auth = getAuthUser(req);
    if (!auth) return reply.code(401).send({ error: "Login required" });
    if (!db) return reply.code(503).send({ error: "Database unavailable" });

    const body = (req.body ?? {}) as {
      name?: string;
      side?: "w" | "b";
      tree?: RepertoireTree;
      pgn?: string;
    };

    const name = body.name?.trim();
    const side = body.side === "b" ? "b" : "w";
    if (!name || !body.tree?.nodes || !body.tree?.rootId) {
      return reply.code(400).send({ error: "name and tree are required" });
    }

    const cards = extractCardsFromTree(body.tree, side);
    if (cards.length === 0) {
      return reply.code(400).send({
        error: `No ${side === "w" ? "White" : "Black"} moves found in this branch tree`,
      });
    }

    const [created] = await db
      .insert(repertoires)
      .values({
        userId: auth.userId,
        name,
        side,
        treeJson: body.tree,
        pgn: body.pgn?.trim() || "",
      })
      .returning();

    await db.insert(repertoireCards).values(
      cards.map((c) => ({
        repertoireId: created.id,
        userId: auth.userId,
        nodeId: c.nodeId,
        fenBefore: c.fenBefore,
        expectedUci: c.expectedUci,
        expectedSan: c.expectedSan,
        lineLabel: c.lineLabel,
      }))
    );

    return {
      repertoire: {
        id: created.id,
        name: created.name,
        side: created.side,
        pgn: created.pgn,
        cardCount: cards.length,
      },
    };
  });

  app.get("/api/repertoires/:id/quiz", async (req, reply) => {
    const auth = getAuthUser(req);
    if (!auth) return reply.code(401).send({ error: "Login required" });
    if (!db) return reply.code(503).send({ error: "Database unavailable" });

    const { id } = req.params as { id: string };
    const q = req.query as { all?: string };
    const includeAll = q.all === "1";

    const [rep] = await db
      .select()
      .from(repertoires)
      .where(and(eq(repertoires.id, id), eq(repertoires.userId, auth.userId)));
    if (!rep) return reply.code(404).send({ error: "Repertoire not found" });

    const cards = await db
      .select()
      .from(repertoireCards)
      .where(and(eq(repertoireCards.repertoireId, id), eq(repertoireCards.userId, auth.userId)))
      .orderBy(asc(repertoireCards.dueAt));

    const now = Date.now();
    const dueCards = includeAll
      ? cards
      : cards.filter((c) => c.dueAt.getTime() <= now);

    const stats = computeRepertoireStats(
      cards.map((c) => ({
        repetitions: c.repetitions,
        lapses: c.lapses,
        lastCorrect: c.lastCorrect,
        dueAt: c.dueAt,
      }))
    );

    return {
      repertoire: { id: rep.id, name: rep.name, side: rep.side, pgn: rep.pgn },
      stats,
      cards: dueCards,
    };
  });

  app.post("/api/repertoires/cards/:cardId/review", async (req, reply) => {
    const auth = getAuthUser(req);
    if (!auth) return reply.code(401).send({ error: "Login required" });
    if (!db) return reply.code(503).send({ error: "Database unavailable" });

    const { cardId } = req.params as { cardId: string };
    const body = (req.body ?? {}) as {
      recalled?: boolean;
      quality?: number;
      scheduler?: "FSRS" | "SM2";
    };
    const recalled = Boolean(body.recalled);
    const quality =
      typeof body.quality === "number" ? body.quality : recalled ? 4 : 1;
    const scheduler = body.scheduler === "SM2" ? "SM2" : "FSRS";

    const [card] = await db
      .select()
      .from(repertoireCards)
      .where(and(eq(repertoireCards.id, cardId), eq(repertoireCards.userId, auth.userId)));
    if (!card) return reply.code(404).send({ error: "Card not found" });

    const prevState = {
      repetitions: card.repetitions,
      intervalDays: card.intervalDays,
      easeFactor: convertEase(card.easeFactor, card, scheduler),
      lapses: card.lapses,
    };
    const next =
      scheduler === "SM2"
        ? computeSm2Next(prevState, quality)
        : computeFsrsNext(prevState, quality, true);

    await db
      .update(repertoireCards)
      .set({
        scheduler,
        repetitions: next.repetitions,
        intervalDays: next.intervalDays,
        easeFactor: next.easeFactor,
        lapses: next.lapses,
        lastCorrect: recalled,
        dueAt: next.nextDueAt,
        lastReviewedAt: new Date(),
      })
      .where(eq(repertoireCards.id, cardId));

    return {
      cardId,
      recalled,
      scheduler,
      repetitions: next.repetitions,
      intervalDays: next.intervalDays,
      easeFactor: next.easeFactor,
      lapses: next.lapses,
      dueAt: next.nextDueAt,
    };
  });

  app.delete("/api/repertoires/:id", async (req, reply) => {
    const auth = getAuthUser(req);
    if (!auth) return reply.code(401).send({ error: "Login required" });
    if (!db) return reply.code(503).send({ error: "Database unavailable" });

    const { id } = req.params as { id: string };
    await db
      .delete(repertoires)
      .where(and(eq(repertoires.id, id), eq(repertoires.userId, auth.userId)));

    return { ok: true };
  });
}
