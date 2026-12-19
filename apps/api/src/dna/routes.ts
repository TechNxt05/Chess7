import type { FastifyInstance } from "fastify";
import { and, desc, eq, or, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { customBots, games, ratings } from "../db/schema.js";
import { getAuthUser } from "../lib/auth.js";

export async function ensureCustomBotsTableExist(): Promise<void> {
  if (!db) return;
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS custom_bots (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        owner_username text NOT NULL,
        name text NOT NULL,
        avatar text NOT NULL DEFAULT '🧬',
        elo integer NOT NULL DEFAULT 1400,
        skill integer NOT NULL DEFAULT 9,
        style text NOT NULL DEFAULT 'BALANCED',
        think_ms integer NOT NULL DEFAULT 380,
        games_analyzed integer NOT NULL DEFAULT 0,
        is_public boolean NOT NULL DEFAULT false,
        bio text NOT NULL,
        opening_book_json jsonb NOT NULL,
        dna_json jsonb NOT NULL,
        created_at timestamp NOT NULL DEFAULT now(),
        updated_at timestamp NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS custom_bots_owner_idx ON custom_bots (owner_id);
      CREATE INDEX IF NOT EXISTS custom_bots_public_idx ON custom_bots (is_public);
    `);
  } catch (err) {
    console.warn("[dna] ensureCustomBotsTableExist:", err instanceof Error ? err.message : err);
  }
}

export async function registerDnaAndCustomBotRoutes(app: FastifyInstance): Promise<void> {
  // Fetch user's historical completed games for Chess DNA profiling
  app.get("/api/dna/games", async (req, reply) => {
    const auth = getAuthUser(req);
    if (!auth) return reply.code(401).send({ error: "Login required" });
    if (!db) return { games: [], rating: 1200 };

    const userGames = await db
      .select()
      .from(games)
      .where(
        and(
          eq(games.status, "COMPLETED"),
          or(eq(games.whiteId, auth.userId), eq(games.blackId, auth.userId))
        )
      )
      .orderBy(desc(games.createdAt))
      .limit(100);

    const userRatings = await db
      .select()
      .from(ratings)
      .where(eq(ratings.userId, auth.userId));

    const blitzOrRapid =
      userRatings.find((r) => r.category === "BLITZ") ??
      userRatings.find((r) => r.category === "RAPID") ??
      userRatings[0];

    const formatted = userGames.map((g) => {
      const state = (g.stateJson ?? {}) as {
        pgn?: string;
        moves?: Array<{
          ply: number;
          color: "w" | "b";
          san: string;
          uci: string;
          timeSpentMs?: number;
        }>;
      };
      return {
        id: g.id,
        userColor: (g.whiteId === auth.userId ? "w" : "b") as "w" | "b",
        whiteName: g.whiteName,
        blackName: g.blackName,
        result: g.result,
        openingName: g.openingName,
        accuracy:
          g.whiteId === auth.userId ? g.whiteAccuracy : g.blackAccuracy,
        pgn: state.pgn ?? "",
        moves: state.moves ?? [],
        createdAt: g.createdAt,
      };
    });

    return {
      games: formatted,
      rating: blitzOrRapid?.rating ?? 1200,
    };
  });

  // List user's private clone bots + public community clone bots
  app.get("/api/bots/custom", async (req) => {
    const auth = getAuthUser(req);
    if (!db) return { bots: [] };

    const rows = auth
      ? await db
          .select()
          .from(customBots)
          .where(or(eq(customBots.isPublic, true), eq(customBots.ownerId, auth.userId)))
          .orderBy(desc(customBots.updatedAt))
      : await db
          .select()
          .from(customBots)
          .where(eq(customBots.isPublic, true))
          .orderBy(desc(customBots.updatedAt));

    return {
      bots: rows.map((b) => ({
        id: b.id,
        ownerId: b.ownerId,
        ownerUsername: b.ownerUsername,
        isMine: Boolean(auth && b.ownerId === auth.userId),
        name: b.name,
        avatar: b.avatar,
        elo: b.elo,
        skill: b.skill,
        style: b.style,
        thinkMs: b.thinkMs,
        gamesAnalyzed: b.gamesAnalyzed,
        isPublic: b.isPublic,
        bio: b.bio,
        openingBook: b.openingBookJson,
        dna: b.dnaJson,
        createdAt: b.createdAt,
      })),
    };
  });

  // Create a private or public Clone Bot from Chess DNA
  app.post("/api/bots/custom", async (req, reply) => {
    const auth = getAuthUser(req);
    if (!auth) return reply.code(401).send({ error: "Login required" });
    if (!db) return reply.code(503).send({ error: "Database unavailable" });

    const body = (req.body ?? {}) as {
      name?: string;
      avatar?: string;
      elo?: number;
      skill?: number;
      style?: string;
      thinkMs?: number;
      gamesAnalyzed?: number;
      isPublic?: boolean;
      bio?: string;
      openingBook?: string[][];
      dna?: Record<string, unknown>;
    };

    const name = body.name?.trim() || `${auth.username} Clone`;
    const [created] = await db
      .insert(customBots)
      .values({
        ownerId: auth.userId,
        ownerUsername: auth.username,
        name,
        avatar: body.avatar?.trim() || "🧬",
        elo: Math.max(400, Math.min(3000, Math.round(Number(body.elo) || 1400))),
        skill: Math.max(0, Math.min(20, Math.round(Number(body.skill) || 9))),
        style: body.style || "BALANCED",
        thinkMs: Math.max(150, Math.min(1000, Math.round(Number(body.thinkMs) || 380))),
        gamesAnalyzed: Math.max(0, Math.round(Number(body.gamesAnalyzed) || 0)),
        isPublic: Boolean(body.isPublic),
        bio: body.bio?.trim() || `Digital chess clone of ${auth.username}.`,
        openingBookJson: Array.isArray(body.openingBook) ? body.openingBook : [],
        dnaJson: body.dna ?? {},
      })
      .returning();

    return { bot: created };
  });

  // Toggle Public/Private visibility
  app.patch("/api/bots/custom/:id", async (req, reply) => {
    const auth = getAuthUser(req);
    if (!auth) return reply.code(401).send({ error: "Login required" });
    if (!db) return reply.code(503).send({ error: "Database unavailable" });

    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { isPublic?: boolean };
    const [updated] = await db
      .update(customBots)
      .set({ isPublic: Boolean(body.isPublic), updatedAt: new Date() })
      .where(and(eq(customBots.id, id), eq(customBots.ownerId, auth.userId)))
      .returning();

    if (!updated) return reply.code(404).send({ error: "Clone bot not found" });
    return { bot: updated };
  });

  app.delete("/api/bots/custom/:id", async (req, reply) => {
    const auth = getAuthUser(req);
    if (!auth) return reply.code(401).send({ error: "Login required" });
    if (!db) return reply.code(503).send({ error: "Database unavailable" });

    const { id } = req.params as { id: string };
    await db
      .delete(customBots)
      .where(and(eq(customBots.id, id), eq(customBots.ownerId, auth.userId)));

    return { ok: true };
  });
}
