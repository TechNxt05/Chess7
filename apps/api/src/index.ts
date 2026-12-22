import crypto from "node:crypto";
import Fastify from "fastify";
import cors from "@fastify/cors";
import { Server } from "socket.io";
import { and, desc, eq, ilike, inArray, or } from "drizzle-orm";
import {
  applyVariantMove,
  createInitialGameState,
  undoLastMove,
  updateGlicko2,
  type Chess7GameState,
  type ChessVariant,
} from "@chess7/chess-engine";
import { db } from "./db/index.js";
import {
  friendLinks,
  friendships,
  games,
  ratings,
  tournamentPlayers,
  tournaments,
  users,
} from "./db/schema.js";
import { getAuthUser, hashPassword, signToken, verifyPassword, verifyToken } from "./lib/auth.js";
import { fetchExternalChessPgn, parseExternalChessUrl } from "./lib/externalImport.js";
import { registerLabRoutes } from "./lab/routes.js";
import { registerHandBrainRoutes } from "./handBrain/routes.js";
import { registerBughouseRoutes } from "./bughouse/routes.js";
import { registerMasterGamesRoutes } from "./masterGames/routes.js";
import { ensurePuzzlesSeeded } from "./puzzles/importLichessCsv.js";
import { registerPuzzleRoutes } from "./puzzles/routes.js";
import { ensureRepertoireTablesExist, registerRepertoireRoutes } from "./repertoires/routes.js";
import { ensureCustomBotsTableExist, registerDnaAndCustomBotRoutes } from "./dna/routes.js";
import { ensurePersonalPuzzlesTableExist, registerPersonalPuzzleRoutes } from "./puzzles/personalRoutes.js";

const app = Fastify({ logger: true });

const CORS_ORIGIN = (process.env.CORS_ORIGIN || "*").trim();
const ALLOWED_ORIGINS =
  CORS_ORIGIN === "*"
    ? true
    : Array.from(
        new Set([
          ...CORS_ORIGIN.split(",").map((o) => o.trim().replace(/\/+$/, "")).filter(Boolean),
          "https://chess7-one.vercel.app",
          "http://localhost:3000",
        ])
      );
await app.register(cors, {
  origin: ALLOWED_ORIGINS,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  credentials: true,
});

interface PlayerNetworkState {
  connected: boolean;
  latencyMs: number;
  disconnectedAt: number | null;
  socketId: string | null;
}

interface LiveGameRoom {
  state: Chess7GameState;
  whiteId?: string | null;
  blackId?: string | null;
  whiteGuestId?: string | null;
  blackGuestId?: string | null;
  lastMoveAt: number;
  inviteCode?: string | null;
  spectators: Set<string>;
  chat: Array<{ id: string; sender: string; text: string; timestamp: string }>;
  drawOfferFrom?: "w" | "b" | null;
  takebackFrom?: "w" | "b" | null;
  network?: { w: PlayerNetworkState; b: PlayerNetworkState };
  disconnectTimers?: {
    w?: ReturnType<typeof setTimeout>;
    b?: ReturnType<typeof setTimeout>;
  };
}

function getRoomNetworkSnapshot(room: LiveGameRoom) {
  const w = room.network?.w ?? { connected: Boolean(room.whiteId || room.whiteGuestId), latencyMs: 60, disconnectedAt: null };
  const b = room.network?.b ?? { connected: Boolean(room.blackId || room.blackGuestId), latencyMs: 60, disconnectedAt: null };
  return {
    w: { connected: w.connected, latencyMs: w.latencyMs, disconnectedAt: w.disconnectedAt },
    b: { connected: b.connected, latencyMs: b.latencyMs, disconnectedAt: b.disconnectedAt },
  };
}

const liveGames = new Map<string, LiveGameRoom>();

interface OnlineUserState {
  sockets: Set<string>;
  status: "ONLINE" | "IN_GAME";
  gameId?: string;
}
const onlineUsers = new Map<string, OnlineUserState>();

interface QueueEntry {
  socketId: string;
  userId?: string | null;
  playerName: string;
  rating: number;
  variant: ChessVariant;
  baseSeconds: number;
  incrementSeconds: number;
  isArmageddon?: boolean;
}
const matchmakingQueue: QueueEntry[] = [];

function persistGameAsync(room: LiveGameRoom) {
  if (!db) return;
  const s = room.state;
  void db
    .insert(games)
    .values({
      id: s.id,
      whiteId: room.whiteId ?? null,
      blackId: room.blackId ?? null,
      whiteName: s.whiteName,
      blackName: s.blackName,
      variant: s.variant,
      baseSeconds: s.baseSeconds,
      incrementSeconds: s.incrementSeconds,
      isRated: Boolean(room.whiteId && room.blackId),
      status: s.status,
      result: s.result,
      resultReason: s.resultReason,
      openingEco: s.openingEco ?? null,
      openingName: s.openingName ?? null,
      inviteCode: room.inviteCode ?? null,
      liveAnalysisEnabled: Boolean(s.liveAnalysisEnabled),
      stateJson: s as unknown as Record<string, unknown>,
    })
    .onConflictDoUpdate({
      target: games.id,
      set: {
        blackId: room.blackId ?? null,
        blackName: s.blackName,
        status: s.status,
        result: s.result,
        resultReason: s.resultReason,
        openingEco: s.openingEco ?? null,
        openingName: s.openingName ?? null,
        stateJson: s as unknown as Record<string, unknown>,
        updatedAt: new Date(),
      },
    })
    .catch(() => {});
}

function computeLevelFromXp(xp: number): number {
  return Math.floor(Math.sqrt(Math.max(0, xp) / 50)) + 1;
}

function getLevelTitle(level: number): string {
  if (level >= 25) return "Cosmic Legend";
  if (level >= 15) return "Grandmaster";
  if (level >= 10) return "Captain Cool";
  if (level >= 6) return "Arena Strategist";
  if (level >= 3) return "Club Tactician";
  return "Novice Pawn";
}

async function awardPlayerXp(userId: string | null | undefined, deltaXp: number) {
  if (!db || !userId || deltaXp <= 0) return;
  try {
    const [u] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!u) return;
    const nextXp = u.xp + deltaXp;
    const nextLevel = computeLevelFromXp(nextXp);
    await db
      .update(users)
      .set({ xp: nextXp, level: nextLevel })
      .where(eq(users.id, userId));
  } catch {
    // ignore XP update error
  }
}

async function applyRatingsIfNeeded(room: LiveGameRoom) {
  if (!db) return;
  const res = room.state.result;
  if (res === "*") return;

  const wScore: 1 | 0.5 | 0 = res === "1-0" ? 1 : res === "0-1" ? 0 : 0.5;
  const bScore: 1 | 0.5 | 0 = res === "0-1" ? 1 : res === "1-0" ? 0 : 0.5;
  const moveBonus = room.state.moves.length >= 20 ? 10 : 0;
  void awardPlayerXp(room.whiteId, (wScore === 1 ? 50 : wScore === 0.5 ? 25 : 15) + moveBonus);
  void awardPlayerXp(room.blackId, (bScore === 1 ? 50 : bScore === 0.5 ? 25 : 15) + moveBonus);

  if (!room.whiteId || !room.blackId) return;
  const category =
    room.state.variant !== "standard"
      ? room.state.variant.toUpperCase()
      : room.state.baseSeconds < 180
        ? "BULLET"
        : room.state.baseSeconds < 600
          ? "BLITZ"
          : room.state.baseSeconds < 1800
            ? "RAPID"
            : "CLASSICAL";

  const ensureRating = async (uid: string) => {
    const rows = await db!
      .select()
      .from(ratings)
      .where(eq(ratings.userId, uid));
    const found = rows.find((r) => r.category === category);
    if (found) return found;
    const [created] = await db!
      .insert(ratings)
      .values({ userId: uid, category, rating: 1200, rd: 200, volatility: 0.06 })
      .returning();
    return created;
  };

  try {
    const [rW, rB] = await Promise.all([ensureRating(room.whiteId), ensureRating(room.blackId)]);
    const wScore: 1 | 0.5 | 0 = res === "1-0" ? 1 : res === "0-1" ? 0 : 0.5;
    const bScore: 1 | 0.5 | 0 = res === "0-1" ? 1 : res === "1-0" ? 0 : 0.5;
    const nextW = updateGlicko2(rW, rB, wScore);
    const nextB = updateGlicko2(rB, rW, bScore);

    await Promise.all([
      db
        .update(ratings)
        .set({
          rating: nextW.rating,
          rd: nextW.rd,
          volatility: nextW.volatility,
          gamesPlayed: rW.gamesPlayed + 1,
          wins: rW.wins + (wScore === 1 ? 1 : 0),
          losses: rW.losses + (wScore === 0 ? 1 : 0),
          draws: rW.draws + (wScore === 0.5 ? 1 : 0),
        })
        .where(eq(ratings.id, rW.id)),
      db
        .update(ratings)
        .set({
          rating: nextB.rating,
          rd: nextB.rd,
          volatility: nextB.volatility,
          gamesPlayed: rB.gamesPlayed + 1,
          wins: rB.wins + (bScore === 1 ? 1 : 0),
          losses: rB.losses + (bScore === 0 ? 1 : 0),
          draws: rB.draws + (bScore === 0.5 ? 1 : 0),
        })
        .where(eq(ratings.id, rB.id)),
    ]);
  } catch {
    // ignore rating failure
  }
}

app.get("/api/health", async () => ({ ok: true, service: "chess7-api" }));

function safeUser(u: typeof users.$inferSelect) {
  const level = computeLevelFromXp(u.xp);
  return {
    id: u.id,
    username: u.username,
    email: u.email,
    friendCode: u.friendCode,
    preferredTheme: u.preferredTheme,
    preferredPieceSet: u.preferredPieceSet,
    preferredSound: u.preferredSound,
    xp: u.xp,
    level,
    rankTitle: getLevelTitle(level),
    currentLevelXp: ((level - 1) ** 2) * 50,
    nextLevelXp: (level ** 2) * 50,
  };
}

function generateFriendCode(): string {
  return `CH7-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
}

// Auth
app.post("/api/auth/register", async (req, reply) => {
  if (!db) return reply.code(503).send({ error: "Database not configured" });
  const body = req.body as { username?: string; email?: string; password?: string };
  const username = body.username?.trim();
  const email = body.email?.trim().toLowerCase();
  if (!username || !email || !body.password || body.password.length < 4) {
    return reply.code(400).send({ error: "Valid username, email, and password (min 4 chars) required" });
  }
  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(or(eq(users.email, email), ilike(users.username, username)))
    .limit(1);
  if (existing.length > 0) {
    return reply.code(409).send({ error: "Username or email is already registered" });
  }

  const [created] = await db
    .insert(users)
    .values({
      username,
      email,
      friendCode: generateFriendCode(),
      passwordHash: hashPassword(body.password),
    })
    .returning();

  await db.insert(ratings).values(
    (["BULLET", "BLITZ", "RAPID", "CLASSICAL"] as const).map((category) => ({
      userId: created.id,
      category,
      rating: 1200,
      rd: 200,
      volatility: 0.06,
    }))
  );

  const token = signToken({ userId: created.id, username: created.username });
  return { token, user: safeUser(created) };
});

app.post("/api/auth/login", async (req, reply) => {
  if (!db) return reply.code(503).send({ error: "Database not configured" });
  const body = req.body as { identifier?: string; email?: string; password?: string };
  const rawId = (body.identifier || body.email || "").trim();
  if (!rawId || !body.password) return reply.code(400).send({ error: "Missing credentials" });
  const [user] = await db
    .select()
    .from(users)
    .where(or(eq(users.email, rawId.toLowerCase()), ilike(users.username, rawId)))
    .limit(1);
  if (!user || !verifyPassword(body.password, user.passwordHash)) {
    return reply.code(401).send({ error: "Invalid username/email or password" });
  }
  await db.update(users).set({ lastSeenAt: new Date() }).where(eq(users.id, user.id));
  const token = signToken({ userId: user.id, username: user.username });
  return { token, user: safeUser(user) };
});

app.get("/api/auth/me", async (req, reply) => {
  const auth = getAuthUser(req);
  if (!auth) return reply.code(401).send({ error: "Unauthorized" });
  if (!db) return { user: { id: auth.userId, username: auth.username, friendCode: "CH7-LOCAL" }, ratings: [], pendingFriendCount: 0 };
  const [user] = await db.select().from(users).where(eq(users.id, auth.userId)).limit(1);
  if (!user) return reply.code(401).send({ error: "User not found" });
  const [userRatings, pending] = await Promise.all([
    db.select().from(ratings).where(eq(ratings.userId, auth.userId)),
    db
      .select({ id: friendships.id })
      .from(friendships)
      .where(and(eq(friendships.addresseeId, auth.userId), eq(friendships.status, "PENDING"))),
  ]);
  return { user: safeUser(user), ratings: userRatings, pendingFriendCount: pending.length };
});

app.patch("/api/auth/preferences", async (req, reply) => {
  const auth = getAuthUser(req);
  if (!auth) return reply.code(401).send({ error: "Unauthorized" });
  if (!db) return reply.code(503).send({ error: "Database not configured" });
  const body = (req.body ?? {}) as {
    preferredTheme?: string;
    preferredPieceSet?: string;
    preferredSound?: string;
  };
  const [updated] = await db
    .update(users)
    .set({
      ...(body.preferredTheme ? { preferredTheme: body.preferredTheme } : {}),
      ...(body.preferredPieceSet ? { preferredPieceSet: body.preferredPieceSet } : {}),
      ...(body.preferredSound ? { preferredSound: body.preferredSound } : {}),
    })
    .where(eq(users.id, auth.userId))
    .returning();
  return { user: safeUser(updated) };
});

// Friends & Friend Links
app.get("/api/friends", async (req, reply) => {
  const auth = getAuthUser(req);
  if (!auth) return reply.code(401).send({ error: "Unauthorized" });
  if (!db) return { friends: [], incoming: [], outgoing: [] };

  const rows = await db
    .select()
    .from(friendships)
    .where(or(eq(friendships.requesterId, auth.userId), eq(friendships.addresseeId, auth.userId)));

  const otherIds = Array.from(
    new Set(rows.map((r) => (r.requesterId === auth.userId ? r.addresseeId : r.requesterId)))
  );
  const otherUsers =
    otherIds.length > 0
      ? await db.select().from(users).where(inArray(users.id, otherIds))
      : [];
  const userMap = new Map(otherUsers.map((u) => [u.id, u]));

  const friends: Array<{
    friendshipId: string;
    id: string;
    username: string;
    friendCode: string;
    status: "ONLINE" | "IN_GAME" | "OFFLINE";
    gameId?: string;
  }> = [];
  const incoming: Array<{ friendshipId: string; id: string; username: string; friendCode: string; createdAt: Date }> = [];
  const outgoing: Array<{ friendshipId: string; id: string; username: string; friendCode: string; createdAt: Date }> = [];

  for (const r of rows) {
    const otherId = r.requesterId === auth.userId ? r.addresseeId : r.requesterId;
    const u = userMap.get(otherId);
    if (!u) continue;
    if (r.status === "ACCEPTED") {
      const pres = onlineUsers.get(u.id);
      friends.push({
        friendshipId: r.id,
        id: u.id,
        username: u.username,
        friendCode: u.friendCode,
        status: pres && pres.sockets.size > 0 ? pres.status : "OFFLINE",
        gameId: pres?.gameId,
      });
    } else if (r.status === "PENDING") {
      if (r.addresseeId === auth.userId) {
        incoming.push({ friendshipId: r.id, id: u.id, username: u.username, friendCode: u.friendCode, createdAt: r.createdAt });
      } else {
        outgoing.push({ friendshipId: r.id, id: u.id, username: u.username, friendCode: u.friendCode, createdAt: r.createdAt });
      }
    }
  }

  friends.sort((a, b) => {
    const rank = (s: string) => (s === "ONLINE" ? 0 : s === "IN_GAME" ? 1 : 2);
    return rank(a.status) - rank(b.status) || a.username.localeCompare(b.username);
  });

  return { friends, incoming, outgoing };
});

app.post("/api/friends/request", async (req, reply) => {
  const auth = getAuthUser(req);
  if (!auth) return reply.code(401).send({ error: "Unauthorized" });
  if (!db) return reply.code(503).send({ error: "Database not configured" });
  const body = (req.body ?? {}) as { target?: string };
  const target = body.target?.trim();
  if (!target) return reply.code(400).send({ error: "Enter a User ID, Friend Code, or Username" });

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(target);
  const [targetUser] = await db
    .select()
    .from(users)
    .where(
      isUuid
        ? eq(users.id, target)
        : or(ilike(users.friendCode, target), ilike(users.username, target))
    )
    .limit(1);

  if (!targetUser) return reply.code(404).send({ error: "Player not found" });
  if (targetUser.id === auth.userId) return reply.code(400).send({ error: "You cannot add yourself" });

  const [existing] = await db
    .select()
    .from(friendships)
    .where(
      or(
        and(eq(friendships.requesterId, auth.userId), eq(friendships.addresseeId, targetUser.id)),
        and(eq(friendships.requesterId, targetUser.id), eq(friendships.addresseeId, auth.userId))
      )
    )
    .limit(1);

  if (existing) {
    if (existing.status === "ACCEPTED") {
      return { ok: true, status: "ALREADY_FRIENDS", message: `Already friends with ${targetUser.username}` };
    }
    if (existing.status === "PENDING" && existing.addresseeId === auth.userId) {
      await db
        .update(friendships)
        .set({ status: "ACCEPTED", updatedAt: new Date() })
        .where(eq(friendships.id, existing.id));
      emitToUser(targetUser.id, "friend:accepted", { byUserId: auth.userId, byUsername: auth.username });
      return { ok: true, status: "ACCEPTED", message: `Accepted ${targetUser.username}'s pending request!` };
    }
    if (existing.status === "PENDING") {
      return { ok: true, status: "ALREADY_SENT", message: `Friend request already sent to ${targetUser.username}` };
    }
    await db
      .update(friendships)
      .set({ requesterId: auth.userId, addresseeId: targetUser.id, status: "PENDING", updatedAt: new Date() })
      .where(eq(friendships.id, existing.id));
  } else {
    await db.insert(friendships).values({
      requesterId: auth.userId,
      addresseeId: targetUser.id,
      status: "PENDING",
    });
  }

  emitToUser(targetUser.id, "friend:request_received", {
    fromUserId: auth.userId,
    fromUsername: auth.username,
  });
  return { ok: true, status: "PENDING", message: `Friend request sent to ${targetUser.username}` };
});

app.post("/api/friends/:id/respond", async (req, reply) => {
  const auth = getAuthUser(req);
  if (!auth) return reply.code(401).send({ error: "Unauthorized" });
  if (!db) return reply.code(503).send({ error: "Database not configured" });
  const { id } = req.params as { id: string };
  const body = (req.body ?? {}) as { action?: "accept" | "decline" };
  const [row] = await db.select().from(friendships).where(eq(friendships.id, id)).limit(1);
  if (!row || row.addresseeId !== auth.userId) {
    return reply.code(404).send({ error: "Friend request not found" });
  }
  const nextStatus = body.action === "accept" ? "ACCEPTED" : "DECLINED";
  await db.update(friendships).set({ status: nextStatus, updatedAt: new Date() }).where(eq(friendships.id, id));
  if (nextStatus === "ACCEPTED") {
    emitToUser(row.requesterId, "friend:accepted", { byUserId: auth.userId, byUsername: auth.username });
    void notifyFriendsPresence(auth.userId);
    void notifyFriendsPresence(row.requesterId);
  }
  return { ok: true, status: nextStatus };
});

app.delete("/api/friends/:id", async (req, reply) => {
  const auth = getAuthUser(req);
  if (!auth) return reply.code(401).send({ error: "Unauthorized" });
  if (!db) return reply.code(503).send({ error: "Database not configured" });
  const { id } = req.params as { id: string };
  const [row] = await db.select().from(friendships).where(eq(friendships.id, id)).limit(1);
  if (!row || (row.requesterId !== auth.userId && row.addresseeId !== auth.userId)) {
    return reply.code(404).send({ error: "Friendship not found" });
  }
  await db.delete(friendships).where(eq(friendships.id, id));
  return { ok: true };
});

app.post("/api/friends/link", async (req, reply) => {
  const auth = getAuthUser(req);
  if (!auth) return reply.code(401).send({ error: "Unauthorized" });
  if (!db) return reply.code(503).send({ error: "Database not configured" });
  const code = crypto.randomBytes(5).toString("hex").toUpperCase();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await db.insert(friendLinks).values({
    creatorId: auth.userId,
    code,
    maxUses: 25,
    uses: 0,
    expiresAt,
  });
  return { code, path: `/friend/add?code=${code}`, expiresAt };
});

app.get("/api/friends/link/:code", async (req, reply) => {
  if (!db) return reply.code(503).send({ error: "Database not configured" });
  const { code } = req.params as { code: string };
  const [link] = await db
    .select()
    .from(friendLinks)
    .where(eq(friendLinks.code, code.trim().toUpperCase()))
    .limit(1);
  if (!link || link.uses >= link.maxUses || link.expiresAt < new Date()) {
    return reply.code(404).send({ error: "Friend invite link is invalid or expired" });
  }
  const [creator] = await db.select().from(users).where(eq(users.id, link.creatorId)).limit(1);
  if (!creator) return reply.code(404).send({ error: "User not found" });
  return {
    valid: true,
    creator: { id: creator.id, username: creator.username, friendCode: creator.friendCode },
    expiresAt: link.expiresAt,
  };
});

app.post("/api/friends/link/:code/accept", async (req, reply) => {
  const auth = getAuthUser(req);
  if (!auth) return reply.code(401).send({ error: "Unauthorized" });
  if (!db) return reply.code(503).send({ error: "Database not configured" });
  const { code } = req.params as { code: string };
  const [link] = await db
    .select()
    .from(friendLinks)
    .where(eq(friendLinks.code, code.trim().toUpperCase()))
    .limit(1);
  if (!link || link.uses >= link.maxUses || link.expiresAt < new Date()) {
    return reply.code(404).send({ error: "Friend invite link is invalid or expired" });
  }
  if (link.creatorId === auth.userId) {
    return reply.code(400).send({ error: "This is your own friend invite link" });
  }

  const [existing] = await db
    .select()
    .from(friendships)
    .where(
      or(
        and(eq(friendships.requesterId, link.creatorId), eq(friendships.addresseeId, auth.userId)),
        and(eq(friendships.requesterId, auth.userId), eq(friendships.addresseeId, link.creatorId))
      )
    )
    .limit(1);

  if (existing) {
    if (existing.status !== "ACCEPTED") {
      await db
        .update(friendships)
        .set({ status: "ACCEPTED", updatedAt: new Date() })
        .where(eq(friendships.id, existing.id));
    }
  } else {
    await db.insert(friendships).values({
      requesterId: link.creatorId,
      addresseeId: auth.userId,
      status: "ACCEPTED",
    });
  }

  await db
    .update(friendLinks)
    .set({ uses: link.uses + 1 })
    .where(eq(friendLinks.id, link.id));

  const [creator] = await db.select().from(users).where(eq(users.id, link.creatorId)).limit(1);
  emitToUser(link.creatorId, "friend:accepted", { byUserId: auth.userId, byUsername: auth.username });
  void notifyFriendsPresence(auth.userId);
  void notifyFriendsPresence(link.creatorId);

  return {
    ok: true,
    friend: creator ? { id: creator.id, username: creator.username, friendCode: creator.friendCode } : null,
  };
});

// Create Friend Challenge / Game
app.post("/api/games/challenge", async (req) => {
  const auth = getAuthUser(req);
  const body = (req.body ?? {}) as {
    variant?: ChessVariant;
    baseSeconds?: number;
    incrementSeconds?: number;
    isArmageddon?: boolean;
    liveAnalysisEnabled?: boolean;
    allowTakeback?: boolean;
    initialFen?: string;
    playerName?: string;
    guestId?: string;
    color?: "w" | "b" | "random";
  };
  const id = crypto.randomBytes(4).toString("hex");
  const inviteCode = crypto.randomBytes(3).toString("hex").toUpperCase();
  const creatorName = auth?.username || body.playerName?.trim() || "Player 1";
  const creatorIsWhite =
    body.color === "w" ? true : body.color === "b" ? false : Math.random() < 0.5;

  const state = createInitialGameState({
    id,
    variant: body.variant ?? "standard",
    whiteName: creatorIsWhite ? creatorName : "Waiting for opponent...",
    blackName: creatorIsWhite ? "Waiting for opponent..." : creatorName,
    baseSeconds: body.baseSeconds ?? 300,
    incrementSeconds: body.incrementSeconds ?? 2,
    isArmageddon: body.isArmageddon,
    liveAnalysisEnabled: Boolean(body.liveAnalysisEnabled),
    allowTakeback: Boolean(body.allowTakeback),
    initialFen: body.initialFen,
  });
  state.status = "WAITING";

  const room: LiveGameRoom = {
    state,
    whiteId: creatorIsWhite ? auth?.userId ?? null : null,
    blackId: creatorIsWhite ? null : auth?.userId ?? null,
    whiteGuestId: creatorIsWhite ? body.guestId ?? null : null,
    blackGuestId: creatorIsWhite ? null : body.guestId ?? null,
    lastMoveAt: Date.now(),
    inviteCode,
    spectators: new Set(),
    chat: [],
  };
  liveGames.set(id, room);
  persistGameAsync(room);

  return {
    gameId: id,
    inviteCode,
    roomCode: inviteCode,
    creatorColor: creatorIsWhite ? "w" : "b",
    liveAnalysisEnabled: Boolean(state.liveAnalysisEnabled),
    state,
  };
});

app.post("/api/games/join-code", async (req, reply) => {
  const body = (req.body ?? {}) as { roomCode?: string };
  const code = body.roomCode?.trim().toUpperCase();
  if (!code) return reply.code(400).send({ error: "Room code is required" });

  for (const room of liveGames.values()) {
    if (room.inviteCode?.toUpperCase() === code && room.state.status !== "ABORTED") {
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
      .where(ilike(games.inviteCode, code))
      .orderBy(desc(games.createdAt))
      .limit(1);
    if (row) {
      return {
        gameId: row.id,
        status: row.status,
        liveAnalysisEnabled: row.liveAnalysisEnabled,
      };
    }
  }

  return reply.code(404).send({ error: "No active room found for that code" });
});

app.get("/api/games/recent", async () => {
  const memoryGames = Array.from(liveGames.values())
    .slice(-15)
    .reverse()
    .map((r) => ({
      id: r.state.id,
      whiteName: r.state.whiteName,
      blackName: r.state.blackName,
      variant: r.state.variant,
      baseSeconds: r.state.baseSeconds,
      incrementSeconds: r.state.incrementSeconds,
      status: r.state.status,
      result: r.state.result,
      movesCount: r.state.moves.length,
    }));
  if (!db) return { games: memoryGames };
  const rows = await db.select().from(games).orderBy(desc(games.updatedAt)).limit(20);
  const dbIds = new Set(rows.map((r) => r.id));
  const combined = [
    ...memoryGames.filter((m) => !dbIds.has(m.id)),
    ...rows.map((r) => ({
      id: r.id,
      whiteName: r.whiteName,
      blackName: r.blackName,
      variant: r.variant,
      baseSeconds: r.baseSeconds,
      incrementSeconds: r.incrementSeconds,
      status: r.status,
      result: r.result,
      movesCount: ((r.stateJson as Chess7GameState | null)?.moves?.length ?? 0),
    })),
  ];
  return { games: combined.slice(0, 20) };
});

app.get("/api/games/active", async (req) => {
  const auth = getAuthUser(req);
  const q = req.query as { guestId?: string };
  const guestId = q.guestId?.trim() || null;
  if (!auth?.userId && !guestId) {
    return { activeGame: null };
  }

  for (const r of liveGames.values()) {
    if (r.state.status !== "LIVE") continue;
    const isWhite =
      (auth?.userId && r.whiteId === auth.userId) ||
      (guestId && r.whiteGuestId === guestId);
    const isBlack =
      (auth?.userId && r.blackId === auth.userId) ||
      (guestId && r.blackGuestId === guestId);
    if (isWhite || isBlack) {
      return {
        activeGame: {
          id: r.state.id,
          variant: r.state.variant,
          whiteName: r.state.whiteName,
          blackName: r.state.blackName,
          turn: r.state.turn,
          status: r.state.status,
          color: isWhite ? ("w" as const) : ("b" as const),
        },
      };
    }
  }

  if (db && auth?.userId) {
    const [row] = await db
      .select()
      .from(games)
      .where(
        and(
          eq(games.status, "LIVE"),
          or(eq(games.whiteId, auth.userId), eq(games.blackId, auth.userId))
        )
      )
      .orderBy(desc(games.updatedAt))
      .limit(1);
    if (row) {
      const state = row.stateJson as Chess7GameState | null;
      return {
        activeGame: {
          id: row.id,
          variant: row.variant,
          whiteName: row.whiteName,
          blackName: row.blackName,
          turn: state?.turn ?? "w",
          status: row.status,
          color: row.whiteId === auth.userId ? ("w" as const) : ("b" as const),
        },
      };
    }
  }

  return { activeGame: null };
});

app.get("/api/games/:id", async (req, reply) => {
  const { id } = req.params as { id: string };
  let room = liveGames.get(id);
  if (!room && db) {
    const [row] = await db.select().from(games).where(eq(games.id, id)).limit(1);
    if (row) {
      room = {
        state: row.stateJson as Chess7GameState,
        whiteId: row.whiteId,
        blackId: row.blackId,
        lastMoveAt: Date.now(),
        inviteCode: row.inviteCode,
        spectators: new Set(),
        chat: [],
      };
      liveGames.set(id, room);
    }
  }
  if (!room) return reply.code(404).send({ error: "Game not found" });
  return {
    state: room.state,
    chat: room.chat,
    inviteCode: room.inviteCode,
    spectatorCount: room.spectators.size,
  };
});

// Universal External Match Importer (Chess.com URL, Lichess Game/Study URL, Chess7 URL)
app.post("/api/games/import", async (req, reply) => {
  const body = (req.body ?? {}) as { input?: string };
  const raw = (body.input ?? "").trim();
  if (!raw) {
    return reply.code(400).send({ error: "Provide a Chess.com, Lichess, or Chess7 URL." });
  }

  const target = parseExternalChessUrl(raw);
  if (!target) {
    return reply.code(400).send({
      error: "Unrecognized URL. Supported: chess.com/game/..., lichess.org/..., lichess.org/study/..., or chess7-one.vercel.app/game/...",
    });
  }

  if (target.provider === "chess7-game") {
    let room = liveGames.get(target.gameId);
    if (!room && db) {
      const [row] = await db.select().from(games).where(eq(games.id, target.gameId)).limit(1);
      if (row) {
        room = {
          state: row.stateJson as Chess7GameState,
          whiteId: row.whiteId,
          blackId: row.blackId,
          lastMoveAt: Date.now(),
          inviteCode: row.inviteCode,
          spectators: new Set(),
          chat: [],
        };
      }
    }
    if (!room) return reply.code(404).send({ error: "Chess7 game not found." });
    return {
      source: "chess7",
      kind: "pgn",
      pgn: room.state.pgn,
      title: `${room.state.whiteName} vs ${room.state.blackName}`,
    };
  }

  try {
    const result = await fetchExternalChessPgn(target);
    return result;
  } catch (err) {
    return reply.code(422).send({
      error: err instanceof Error ? err.message : "Failed to import external game.",
    });
  }
});

// Save Post-Game / Live Analysis Stats (Idempotent per game)
app.post("/api/games/:id/analysis", async (req, reply) => {
  if (!db) return { ok: true, persisted: false };
  const { id } = req.params as { id: string };
  const body = (req.body ?? {}) as {
    whiteAccuracy?: number;
    blackAccuracy?: number;
    whiteCounts?: Record<string, number>;
    blackCounts?: Record<string, number>;
  };

  const [row] = await db.select().from(games).where(eq(games.id, id)).limit(1);
  if (!row) return reply.code(404).send({ error: "Game not found" });
  if (row.analysisJson) return { ok: true, alreadySaved: true };

  const wAcc = typeof body.whiteAccuracy === "number" ? body.whiteAccuracy : 0;
  const bAcc = typeof body.blackAccuracy === "number" ? body.blackAccuracy : 0;
  const wc = body.whiteCounts ?? {};
  const bc = body.blackCounts ?? {};

  await db
    .update(games)
    .set({
      whiteAccuracy: wAcc,
      blackAccuracy: bAcc,
      whiteBestMoves: wc.BEST ?? 0,
      blackBestMoves: bc.BEST ?? 0,
      analysisJson: { whiteAccuracy: wAcc, blackAccuracy: bAcc, whiteCounts: wc, blackCounts: bc },
      updatedAt: new Date(),
    })
    .where(eq(games.id, id));

  const applyToUser = async (uid: string | null, acc: number, counts: Record<string, number>) => {
    if (!uid || !db) return;
    const [u] = await db.select().from(users).where(eq(users.id, uid)).limit(1);
    if (!u) return;
    const best = counts.BEST ?? 0;
    const brilliant = counts.BRILLIANT ?? 0;
    const great = counts.GREAT ?? 0;
    const inaccuracy = counts.INACCURACY ?? 0;
    const mistake = counts.MISTAKE ?? 0;
    const blunder = counts.BLUNDER ?? 0;
    const bonusXp = brilliant * 10 + best * 2;
    const nextXp = u.xp + bonusXp;
    await db
      .update(users)
      .set({
        xp: nextXp,
        level: computeLevelFromXp(nextXp),
        bestMoveCount: u.bestMoveCount + best,
        brilliantCount: u.brilliantCount + brilliant,
        greatCount: u.greatCount + great,
        inaccuracyCount: u.inaccuracyCount + inaccuracy,
        mistakeCount: u.mistakeCount + mistake,
        blunderCount: u.blunderCount + blunder,
        accuracySum: u.accuracySum + acc,
        accuracyGames: u.accuracyGames + (acc > 0 ? 1 : 0),
      })
      .where(eq(users.id, uid));
  };

  await Promise.all([
    applyToUser(row.whiteId, wAcc, wc),
    applyToUser(row.blackId, bAcc, bc),
  ]);

  return { ok: true, persisted: true };
});

// Comprehensive Player Profile + H2H + Previous Matches & Analysis
app.get("/api/profile/:target", async (req, reply) => {
  if (!db) return reply.code(503).send({ error: "Database not configured" });
  const auth = getAuthUser(req);
  const { target } = req.params as { target: string };

  let targetUser: typeof users.$inferSelect | undefined;
  if (target === "me") {
    if (!auth) return reply.code(401).send({ error: "Unauthorized" });
    [targetUser] = await db.select().from(users).where(eq(users.id, auth.userId)).limit(1);
  } else {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(target);
    [targetUser] = await db
      .select()
      .from(users)
      .where(
        isUuid
          ? eq(users.id, target)
          : or(ilike(users.friendCode, target), ilike(users.username, target))
      )
      .limit(1);
  }

  if (!targetUser) return reply.code(404).send({ error: "Player profile not found" });

  const [userRatings, userGames] = await Promise.all([
    db.select().from(ratings).where(eq(ratings.userId, targetUser.id)),
    db
      .select()
      .from(games)
      .where(
        and(
          eq(games.status, "COMPLETED"),
          or(eq(games.whiteId, targetUser.id), eq(games.blackId, targetUser.id))
        )
      )
      .orderBy(desc(games.updatedAt))
      .limit(100),
  ]);

  let wins = 0;
  let losses = 0;
  let draws = 0;
  const h2hMap = new Map<
    string,
    { opponentId: string | null; opponentName: string; games: number; wins: number; losses: number; draws: number }
  >();

  let viewerH2H = {
    total: 0,
    viewerWins: 0,
    targetWins: 0,
    draws: 0,
  };

  for (const g of userGames) {
    const isWhite = g.whiteId === targetUser.id;
    const oppId = isWhite ? g.blackId : g.whiteId;
    const oppName = isWhite ? g.blackName : g.whiteName;
    const won = (isWhite && g.result === "1-0") || (!isWhite && g.result === "0-1");
    const lost = (isWhite && g.result === "0-1") || (!isWhite && g.result === "1-0");
    const drew = g.result === "1/2-1/2";

    if (won) wins += 1;
    else if (lost) losses += 1;
    else if (drew) draws += 1;

    const hKey = oppId || `name:${oppName}`;
    const cur = h2hMap.get(hKey) ?? {
      opponentId: oppId ?? null,
      opponentName: oppName,
      games: 0,
      wins: 0,
      losses: 0,
      draws: 0,
    };
    cur.games += 1;
    if (won) cur.wins += 1;
    else if (lost) cur.losses += 1;
    else if (drew) cur.draws += 1;
    h2hMap.set(hKey, cur);

    if (auth && auth.userId !== targetUser.id && oppId === auth.userId) {
      viewerH2H.total += 1;
      if (lost) viewerH2H.viewerWins += 1;
      else if (won) viewerH2H.targetWins += 1;
      else if (drew) viewerH2H.draws += 1;
    }
  }

  const totalGames = wins + losses + draws;
  const winPct = totalGames > 0 ? Math.round((wins / totalGames) * 1000) / 10 : 0;
  const lossPct = totalGames > 0 ? Math.round((losses / totalGames) * 1000) / 10 : 0;
  const drawPct = totalGames > 0 ? Math.round((draws / totalGames) * 1000) / 10 : 0;

  let isFriend = false;
  if (auth && auth.userId !== targetUser.id) {
    const [fRow] = await db
      .select({ id: friendships.id })
      .from(friendships)
      .where(
        and(
          eq(friendships.status, "ACCEPTED"),
          or(
            and(eq(friendships.requesterId, auth.userId), eq(friendships.addresseeId, targetUser.id)),
            and(eq(friendships.requesterId, targetUser.id), eq(friendships.addresseeId, auth.userId))
          )
        )
      )
      .limit(1);
    isFriend = Boolean(fRow);
  }

  const pres = onlineUsers.get(targetUser.id);

  return {
    user: {
      ...safeUser(targetUser),
      presenceStatus: pres && pres.sockets.size > 0 ? pres.status : "OFFLINE",
      currentGameId: pres?.gameId ?? null,
    },
    isSelf: auth?.userId === targetUser.id,
    isFriend,
    ratings: userRatings,
    stats: {
      totalGames,
      wins,
      losses,
      draws,
      winPct,
      lossPct,
      drawPct,
      averageAccuracy:
        targetUser.accuracyGames > 0
          ? Math.round((targetUser.accuracySum / targetUser.accuracyGames) * 10) / 10
          : null,
      bestMoveCount: targetUser.bestMoveCount,
      brilliantCount: targetUser.brilliantCount,
      greatCount: targetUser.greatCount,
      inaccuracyCount: targetUser.inaccuracyCount,
      mistakeCount: targetUser.mistakeCount,
      blunderCount: targetUser.blunderCount,
    },
    headToHeadSummary: Array.from(h2hMap.values())
      .sort((a, b) => b.games - a.games)
      .slice(0, 12)
      .map((h) => ({
        ...h,
        winPct: h.games > 0 ? Math.round((h.wins / h.games) * 1000) / 10 : 0,
      })),
    headToHeadVsViewer:
      auth && auth.userId !== targetUser.id
        ? {
            ...viewerH2H,
            viewerWinPct:
              viewerH2H.total > 0
                ? Math.round((viewerH2H.viewerWins / viewerH2H.total) * 1000) / 10
                : 0,
          }
        : null,
    recentMatches: userGames.slice(0, 25).map((g) => {
      const state = g.stateJson as Chess7GameState | null;
      return {
        id: g.id,
        whiteId: g.whiteId,
        blackId: g.blackId,
        whiteName: g.whiteName,
        blackName: g.blackName,
        variant: g.variant,
        baseSeconds: g.baseSeconds,
        incrementSeconds: g.incrementSeconds,
        result: g.result,
        resultReason: g.resultReason,
        openingEco: g.openingEco,
        openingName: g.openingName,
        whiteAccuracy: g.whiteAccuracy,
        blackAccuracy: g.blackAccuracy,
        whiteBestMoves: g.whiteBestMoves,
        blackBestMoves: g.blackBestMoves,
        pgn: state?.pgn ?? "",
        movesCount: state?.moves?.length ?? 0,
        createdAt: g.createdAt,
      };
    }),
  };
});

// Tournaments
const memoryTournaments: Array<{
  id: string;
  name: string;
  format: string;
  variant: string;
  baseSeconds: number;
  incrementSeconds: number;
  rounds: number;
  status: string;
  players: Array<{ name: string; score: number; wins: number }>;
}> = [];

app.get("/api/tournaments", async () => {
  if (!db) return { tournaments: memoryTournaments };
  const rows = await db.select().from(tournaments).orderBy(desc(tournaments.createdAt)).limit(20);
  const allPlayers = await db.select().from(tournamentPlayers);
  return {
    tournaments: rows.map((t) => ({
      ...t,
      players: allPlayers
        .filter((p) => p.tournamentId === t.id)
        .map((p) => ({ name: p.playerName, score: p.score, wins: p.wins })),
    })),
  };
});

app.post("/api/tournaments", async (req) => {
  const auth = getAuthUser(req);
  const body = req.body as {
    name?: string;
    format?: string;
    variant?: string;
    baseSeconds?: number;
    incrementSeconds?: number;
    rounds?: number;
  };
  const name = body.name?.trim() || "Chess7 Arena";
  if (!db) {
    const t = {
      id: crypto.randomUUID(),
      name,
      format: body.format ?? "SWISS",
      variant: body.variant ?? "standard",
      baseSeconds: body.baseSeconds ?? 300,
      incrementSeconds: body.incrementSeconds ?? 2,
      rounds: body.rounds ?? 5,
      status: "UPCOMING",
      players: [],
    };
    memoryTournaments.unshift(t);
    return { tournament: t };
  }
  const [created] = await db
    .insert(tournaments)
    .values({
      name,
      format: body.format ?? "SWISS",
      variant: body.variant ?? "standard",
      baseSeconds: body.baseSeconds ?? 300,
      incrementSeconds: body.incrementSeconds ?? 2,
      rounds: body.rounds ?? 5,
      createdBy: auth?.userId ?? null,
    })
    .returning();
  return { tournament: { ...created, players: [] } };
});

app.post("/api/tournaments/:id/join", async (req, reply) => {
  const { id } = req.params as { id: string };
  const auth = getAuthUser(req);
  const body = (req.body ?? {}) as { playerName?: string };
  const name = auth?.username || body.playerName?.trim() || "Player";
  if (!db) {
    const t = memoryTournaments.find((x) => x.id === id);
    if (!t) return reply.code(404).send({ error: "Tournament not found" });
    if (!t.players.some((p) => p.name === name)) t.players.push({ name, score: 0, wins: 0 });
    return { tournament: t };
  }
  await db.insert(tournamentPlayers).values({
    tournamentId: id,
    userId: auth?.userId ?? null,
    playerName: name,
  });
  return { ok: true };
});

// Socket.IO Real-Time Server
const io = new Server(app.server, {
  cors: {
    origin: ALLOWED_ORIGINS,
    credentials: true,
  },
});

function emitToUser(userId: string, event: string, data: unknown) {
  const entry = onlineUsers.get(userId);
  if (!entry) return;
  for (const sid of entry.sockets) {
    io.to(sid).emit(event, data);
  }
}

async function notifyFriendsPresence(userId: string) {
  if (!db) return;
  try {
    const rows = await db
      .select()
      .from(friendships)
      .where(
        and(
          eq(friendships.status, "ACCEPTED"),
          or(eq(friendships.requesterId, userId), eq(friendships.addresseeId, userId))
        )
      );
    const entry = onlineUsers.get(userId);
    const status = entry && entry.sockets.size > 0 ? entry.status : "OFFLINE";
    const gameId = entry?.gameId;
    for (const r of rows) {
      const friendId = r.requesterId === userId ? r.addresseeId : r.requesterId;
      emitToUser(friendId, "presence:update", { userId, status, gameId });
    }
  } catch {
    // ignore presence broadcast error
  }
}

function setUserGameStatus(userId: string | null | undefined, status: "ONLINE" | "IN_GAME", gameId?: string) {
  if (!userId) return;
  const entry = onlineUsers.get(userId);
  if (!entry) return;
  entry.status = status;
  entry.gameId = gameId;
  void notifyFriendsPresence(userId);
}

io.use((socket, next) => {
  const token = (socket.handshake.auth as { token?: string } | undefined)?.token;
  if (token) {
    socket.data.user = verifyToken(token);
  }
  socket.data.gameRoles = new Map<string, "w" | "b" | "spectator">();
  next();
});

io.on("connection", (socket) => {
  const authUser = socket.data.user as { userId: string; username: string } | null | undefined;
  if (authUser?.userId) {
    let entry = onlineUsers.get(authUser.userId);
    if (!entry) {
      entry = { sockets: new Set(), status: "ONLINE" };
      onlineUsers.set(authUser.userId, entry);
    }
    entry.sockets.add(socket.id);
    void notifyFriendsPresence(authUser.userId);
  }

  // Real-time Direct Friend Match Invite
  socket.on(
    "match:invite",
    (payload: {
      toUserId: string;
      variant?: ChessVariant;
      baseSeconds?: number;
      incrementSeconds?: number;
      isArmageddon?: boolean;
      colorPref?: "w" | "b" | "random";
      liveAnalysisEnabled?: boolean;
      allowTakeback?: boolean;
      initialFen?: string;
    }) => {
      if (!authUser?.userId || !payload.toUserId) return;
      const gameId = crypto.randomBytes(4).toString("hex");
      const inviteCode = crypto.randomBytes(3).toString("hex").toUpperCase();
      const creatorIsWhite =
        payload.colorPref === "w" ? true : payload.colorPref === "b" ? false : Math.random() < 0.5;

      const state = createInitialGameState({
        id: gameId,
        variant: payload.variant ?? "standard",
        whiteName: creatorIsWhite ? authUser.username : "Waiting for opponent...",
        blackName: creatorIsWhite ? "Waiting for opponent..." : authUser.username,
        baseSeconds: payload.baseSeconds ?? 300,
        incrementSeconds: payload.incrementSeconds ?? 2,
        isArmageddon: payload.isArmageddon,
        liveAnalysisEnabled: Boolean(payload.liveAnalysisEnabled),
        allowTakeback: Boolean(payload.allowTakeback),
        initialFen: payload.initialFen,
      });
      state.status = "WAITING";

      const room: LiveGameRoom = {
        state,
        whiteId: creatorIsWhite ? authUser.userId : null,
        blackId: creatorIsWhite ? null : authUser.userId,
        lastMoveAt: Date.now(),
        inviteCode,
        spectators: new Set(),
        chat: [],
      };
      liveGames.set(gameId, room);
      persistGameAsync(room);

      socket.emit("match:invite_created", {
        gameId,
        inviteCode,
        color: creatorIsWhite ? "w" : "b",
      });

      emitToUser(payload.toUserId, "match:invite_received", {
        gameId,
        inviteCode,
        fromUserId: authUser.userId,
        fromUsername: authUser.username,
        variant: state.variant,
        baseSeconds: state.baseSeconds,
        incrementSeconds: state.incrementSeconds,
        liveAnalysisEnabled: Boolean(state.liveAnalysisEnabled),
        opponentColor: creatorIsWhite ? "b" : "w",
      });
    }
  );

  socket.on(
    "match:invite_respond",
    ({
      gameId,
      toUserId,
      accepted,
    }: {
      gameId: string;
      toUserId: string;
      accepted: boolean;
    }) => {
      if (!authUser?.userId) return;
      if (!accepted) {
        emitToUser(toUserId, "match:invite_declined", {
          gameId,
          byUsername: authUser.username,
        });
        return;
      }
      emitToUser(toUserId, "match:invite_accepted", {
        gameId,
        byUsername: authUser.username,
      });
      socket.emit("match:invite_accepted", { gameId });
    }
  );

  socket.on("queue:join", (payload: Omit<QueueEntry, "socketId">) => {
    const existingIdx = matchmakingQueue.findIndex((q) => q.socketId === socket.id);
    if (existingIdx >= 0) matchmakingQueue.splice(existingIdx, 1);

    const oppIdx = matchmakingQueue.findIndex(
      (q) =>
        q.variant === payload.variant &&
        q.baseSeconds === payload.baseSeconds &&
        q.incrementSeconds === payload.incrementSeconds &&
        q.socketId !== socket.id
    );

    if (oppIdx >= 0) {
      const opp = matchmakingQueue.splice(oppIdx, 1)[0];
      const gameId = crypto.randomBytes(4).toString("hex");
      const firstIsWhite = Math.random() < 0.5;
      const white = firstIsWhite ? payload : opp;
      const black = firstIsWhite ? opp : payload;

      const state = createInitialGameState({
        id: gameId,
        variant: payload.variant,
        whiteName: white.playerName,
        blackName: black.playerName,
        whiteRating: white.rating,
        blackRating: black.rating,
        baseSeconds: payload.baseSeconds,
        incrementSeconds: payload.incrementSeconds,
        isArmageddon: payload.isArmageddon,
        liveAnalysisEnabled: false,
      });

      const room: LiveGameRoom = {
        state,
        whiteId: white.userId ?? null,
        blackId: black.userId ?? null,
        lastMoveAt: Date.now(),
        spectators: new Set(),
        chat: [],
      };
      liveGames.set(gameId, room);
      persistGameAsync(room);
      setUserGameStatus(room.whiteId, "IN_GAME", gameId);
      setUserGameStatus(room.blackId, "IN_GAME", gameId);

      io.to(opp.socketId).emit("match:found", {
        gameId,
        color: firstIsWhite ? "b" : "w",
        state,
      });
      socket.emit("match:found", {
        gameId,
        color: firstIsWhite ? "w" : "b",
        state,
      });
    } else {
      matchmakingQueue.push({ ...payload, socketId: socket.id });
      socket.emit("queue:waiting", { position: matchmakingQueue.length });
    }
  });

  socket.on("queue:leave", () => {
    const idx = matchmakingQueue.findIndex((q) => q.socketId === socket.id);
    if (idx >= 0) matchmakingQueue.splice(idx, 1);
  });

  socket.on(
    "game:join",
    async ({
      gameId,
      playerName,
      userId,
      guestId,
      spectate,
    }: {
      gameId: string;
      playerName?: string;
      userId?: string;
      guestId?: string;
      spectate?: boolean;
    }) => {
      socket.join(`game:${gameId}`);
      let room = liveGames.get(gameId);
      if (!room && db) {
        try {
          const [row] = await db.select().from(games).where(eq(games.id, gameId));
          if (row?.stateJson) {
            room = {
              state: row.stateJson as unknown as Chess7GameState,
              whiteId: row.whiteId,
              blackId: row.blackId,
              lastMoveAt: Date.now(),
              inviteCode: row.inviteCode,
              spectators: new Set(),
              chat: [],
            };
            liveGames.set(gameId, room);
          }
        } catch {
          // ignore DB rehydration errors
        }
      }
      if (!room) return;

      const resolvedUserId = authUser?.userId || userId || null;
      const resolvedGuestId = guestId?.trim() || null;
      const resolvedName = authUser?.username || playerName?.trim() || "Player";
      const rolesMap = socket.data.gameRoles as Map<string, "w" | "b" | "spectator">;

      let role: "w" | "b" | "spectator" = "spectator";

      if (spectate) {
        role = "spectator";
      } else if (resolvedUserId && room.whiteId === resolvedUserId) {
        role = "w";
      } else if (resolvedUserId && room.blackId === resolvedUserId) {
        role = "b";
      } else if (resolvedGuestId && room.whiteGuestId === resolvedGuestId) {
        role = "w";
      } else if (resolvedGuestId && room.blackGuestId === resolvedGuestId) {
        role = "b";
      } else if (room.state.status === "WAITING") {
        if (room.state.blackName === "Waiting for opponent...") {
          let whiteName = room.state.whiteName;
          let blackName = resolvedName;
          if (blackName.toLowerCase() === whiteName.toLowerCase()) {
            if (blackName === "Player 7" || blackName === "Player") {
              whiteName = "Player 1";
              blackName = "Player 2";
            } else {
              blackName = `${blackName} (2)`;
            }
          }
          room.state = { ...room.state, whiteName, blackName, status: "LIVE" };
          room.blackId = resolvedUserId;
          room.blackGuestId = resolvedGuestId;
          room.lastMoveAt = Date.now();
          role = "b";
          persistGameAsync(room);
          setUserGameStatus(room.whiteId, "IN_GAME", gameId);
          setUserGameStatus(room.blackId, "IN_GAME", gameId);
          io.to(`game:${gameId}`).emit("game:state", { state: room.state });
        } else if (room.state.whiteName === "Waiting for opponent...") {
          let blackName = room.state.blackName;
          let whiteName = resolvedName;
          if (whiteName.toLowerCase() === blackName.toLowerCase()) {
            if (whiteName === "Player 7" || whiteName === "Player") {
              blackName = "Player 1";
              whiteName = "Player 2";
            } else {
              whiteName = `${whiteName} (2)`;
            }
          }
          room.state = { ...room.state, whiteName, blackName, status: "LIVE" };
          room.whiteId = resolvedUserId;
          room.whiteGuestId = resolvedGuestId;
          room.lastMoveAt = Date.now();
          role = "w";
          persistGameAsync(room);
          setUserGameStatus(room.whiteId, "IN_GAME", gameId);
          setUserGameStatus(room.blackId, "IN_GAME", gameId);
          io.to(`game:${gameId}`).emit("game:state", { state: room.state });
        }
      } else if (!room.whiteId && !room.whiteGuestId && resolvedName === room.state.whiteName) {
        role = "w";
      } else if (!room.blackId && !room.blackGuestId && resolvedName === room.state.blackName) {
        role = "b";
      }

      rolesMap.set(gameId, role);
      if (role === "spectator") {
        room.spectators.add(socket.id);
        io.to(`game:${gameId}`).emit("game:spectator_count", { count: room.spectators.size });
      } else {
        room.spectators.delete(socket.id);
        if (!room.network) {
          room.network = {
            w: { connected: false, latencyMs: 60, disconnectedAt: null, socketId: null },
            b: { connected: false, latencyMs: 60, disconnectedAt: null, socketId: null },
          };
        }
        if (room.disconnectTimers?.[role]) {
          clearTimeout(room.disconnectTimers[role]);
          delete room.disconnectTimers[role];
        }
        room.network[role] = {
          connected: true,
          latencyMs: room.network[role].latencyMs || 60,
          disconnectedAt: null,
          socketId: socket.id,
        };
        io.to(`game:${gameId}`).emit("game:network", getRoomNetworkSnapshot(room));
      }

      socket.emit("game:role", { role });
      socket.emit("game:spectator_count", { count: room.spectators.size });
      socket.emit("game:state", { state: room.state });
      socket.emit("game:network", getRoomNetworkSnapshot(room));
    }
  );

  socket.on(
    "game:ping",
    ({
      gameId,
      clientTs,
      latencyMs,
    }: {
      gameId: string;
      clientTs: number;
      latencyMs?: number;
    }) => {
      socket.emit("game:pong", { clientTs });
      const room = liveGames.get(gameId);
      if (!room || typeof latencyMs !== "number" || !Number.isFinite(latencyMs)) return;
      const rolesMap = socket.data.gameRoles as Map<string, "w" | "b" | "spectator">;
      const role = rolesMap.get(gameId);
      if (role !== "w" && role !== "b") return;
      if (!room.network) {
        room.network = {
          w: { connected: false, latencyMs: 60, disconnectedAt: null, socketId: null },
          b: { connected: false, latencyMs: 60, disconnectedAt: null, socketId: null },
        };
      }
      room.network[role] = {
        ...room.network[role],
        connected: true,
        latencyMs: Math.max(1, Math.min(9999, Math.round(latencyMs))),
        disconnectedAt: null,
        socketId: socket.id,
      };
      io.to(`game:${gameId}`).emit("game:network", getRoomNetworkSnapshot(room));
    }
  );

  socket.on(
    "game:move",
    ({
      gameId,
      from,
      to,
      promotion,
    }: {
      gameId: string;
      from: string;
      to: string;
      promotion?: "q" | "r" | "b" | "n";
    }) => {
      const room = liveGames.get(gameId);
      if (!room || room.state.status !== "LIVE") return;
      const rolesMap = socket.data.gameRoles as Map<string, "w" | "b" | "spectator">;
      const role = rolesMap.get(gameId);
      if (role === "spectator" || (role && role !== room.state.turn)) return;

      const now = Date.now();
      const elapsedMs = room.state.moves.length === 0 ? 0 : Math.max(0, now - room.lastMoveAt);
      const activeTimeMs =
        room.state.turn === "w" ? room.state.whiteTimeMs : room.state.blackTimeMs;
      if (room.state.moves.length > 0 && elapsedMs >= activeTimeMs) {
        const loserColor = room.state.turn;
        room.state = {
          ...room.state,
          whiteTimeMs: loserColor === "w" ? 0 : room.state.whiteTimeMs,
          blackTimeMs: loserColor === "b" ? 0 : room.state.blackTimeMs,
          status: "COMPLETED",
          result: loserColor === "w" ? "0-1" : "1-0",
          resultReason: `${loserColor === "w" ? room.state.whiteName : room.state.blackName} ran out of time`,
        };
        io.to(`game:${gameId}`).emit("game:state", { state: room.state });
        setUserGameStatus(room.whiteId, "ONLINE");
        setUserGameStatus(room.blackId, "ONLINE");
        persistGameAsync(room);
        void applyRatingsIfNeeded(room);
        return;
      }
      const next = applyVariantMove(room.state, { from, to, promotion, elapsedMs });
      if (!next) return;

      room.state = next;
      room.lastMoveAt = now;
      room.drawOfferFrom = null;
      room.takebackFrom = null;
      io.to(`game:${gameId}`).emit("game:state", { state: room.state });
      persistGameAsync(room);
      if (room.state.status === "COMPLETED") {
        setUserGameStatus(room.whiteId, "ONLINE");
        setUserGameStatus(room.blackId, "ONLINE");
        void applyRatingsIfNeeded(room);
      }
    }
  );

  socket.on("game:resign", ({ gameId, color }: { gameId: string; color: "w" | "b" }) => {
    const room = liveGames.get(gameId);
    if (!room || room.state.status !== "LIVE") return;
    const rolesMap = socket.data.gameRoles as Map<string, "w" | "b" | "spectator">;
    const role = rolesMap.get(gameId);
    if (role === "spectator") return;
    const resignColor = role === "w" || role === "b" ? role : color;
    room.state = {
      ...room.state,
      status: "COMPLETED",
      result: resignColor === "w" ? "0-1" : "1-0",
      resultReason: `${resignColor === "w" ? room.state.whiteName : room.state.blackName} resigned`,
    };
    io.to(`game:${gameId}`).emit("game:state", { state: room.state });
    setUserGameStatus(room.whiteId, "ONLINE");
    setUserGameStatus(room.blackId, "ONLINE");
    persistGameAsync(room);
    void applyRatingsIfNeeded(room);
  });

  socket.on("game:takeback_request", ({ gameId, color }: { gameId: string; color: "w" | "b" }) => {
    const room = liveGames.get(gameId);
    if (!room || room.state.status !== "LIVE" || !room.state.allowTakeback || room.state.moves.length === 0) return;
    const rolesMap = socket.data.gameRoles as Map<string, "w" | "b" | "spectator">;
    const role = rolesMap.get(gameId);
    if (role === "spectator") return;
    const reqColor = role === "w" || role === "b" ? role : color;
    room.takebackFrom = reqColor;
    io.to(`game:${gameId}`).emit("game:takeback_requested", { from: reqColor });
  });

  socket.on("game:takeback_accept", ({ gameId }: { gameId: string }) => {
    const room = liveGames.get(gameId);
    if (!room || room.state.status !== "LIVE" || !room.state.allowTakeback || !room.takebackFrom) return;
    const rolesMap = socket.data.gameRoles as Map<string, "w" | "b" | "spectator">;
    const role = rolesMap.get(gameId);
    if (role === "spectator" || role === room.takebackFrom) return;
    const undone = undoLastMove(room.state);
    if (!undone) return;
    room.state = undone;
    room.takebackFrom = null;
    room.lastMoveAt = Date.now();
    io.to(`game:${gameId}`).emit("game:state", { state: room.state });
    io.to(`game:${gameId}`).emit("game:takeback_resolved", { accepted: true });
    persistGameAsync(room);
  });

  socket.on("game:takeback_decline", ({ gameId }: { gameId: string }) => {
    const room = liveGames.get(gameId);
    if (!room) return;
    room.takebackFrom = null;
    io.to(`game:${gameId}`).emit("game:takeback_resolved", { accepted: false });
  });

  socket.on("game:flag", ({ gameId, loserColor }: { gameId: string; loserColor: "w" | "b" }) => {
    const room = liveGames.get(gameId);
    if (!room || room.state.status !== "LIVE" || room.state.moves.length === 0) return;
    const rolesMap = socket.data.gameRoles as Map<string, "w" | "b" | "spectator">;
    if (rolesMap.get(gameId) === "spectator") return;

    const activeTurn = room.state.turn;
    if (loserColor !== activeTurn) return;
    const baseMs = activeTurn === "w" ? room.state.whiteTimeMs : room.state.blackTimeMs;
    const elapsedMs = Math.max(0, Date.now() - room.lastMoveAt);
    if (baseMs - elapsedMs > 1500) return;

    room.state = {
      ...room.state,
      whiteTimeMs: activeTurn === "w" ? 0 : room.state.whiteTimeMs,
      blackTimeMs: activeTurn === "b" ? 0 : room.state.blackTimeMs,
      status: "COMPLETED",
      result: activeTurn === "w" ? "0-1" : "1-0",
      resultReason: `${activeTurn === "w" ? room.state.whiteName : room.state.blackName} ran out of time`,
    };
    io.to(`game:${gameId}`).emit("game:state", { state: room.state });
    setUserGameStatus(room.whiteId, "ONLINE");
    setUserGameStatus(room.blackId, "ONLINE");
    persistGameAsync(room);
    void applyRatingsIfNeeded(room);
  });

  socket.on("game:takeback_request", ({ gameId, color }: { gameId: string; color: "w" | "b" }) => {
    const room = liveGames.get(gameId);
    if (!room || room.state.status !== "LIVE" || !room.state.allowTakeback || room.state.moves.length === 0) return;
    const rolesMap = socket.data.gameRoles as Map<string, "w" | "b" | "spectator">;
    const role = rolesMap.get(gameId);
    if (role === "spectator") return;
    const reqColor = role === "w" || role === "b" ? role : color;
    room.takebackFrom = reqColor;
    io.to(`game:${gameId}`).emit("game:takeback_requested", { from: reqColor });
  });

  socket.on("game:takeback_accept", ({ gameId }: { gameId: string }) => {
    const room = liveGames.get(gameId);
    if (!room || room.state.status !== "LIVE" || !room.state.allowTakeback || !room.takebackFrom) return;
    const rolesMap = socket.data.gameRoles as Map<string, "w" | "b" | "spectator">;
    const role = rolesMap.get(gameId);
    if (role === "spectator" || role === room.takebackFrom) return;
    const undone = undoLastMove(room.state);
    if (!undone) return;
    room.state = undone;
    room.takebackFrom = null;
    room.lastMoveAt = Date.now();
    io.to(`game:${gameId}`).emit("game:state", { state: room.state });
    io.to(`game:${gameId}`).emit("game:takeback_resolved", { accepted: true });
    persistGameAsync(room);
  });

  socket.on("game:takeback_decline", ({ gameId }: { gameId: string }) => {
    const room = liveGames.get(gameId);
    if (!room) return;
    room.takebackFrom = null;
    io.to(`game:${gameId}`).emit("game:takeback_resolved", { accepted: false });
  });

  socket.on("game:draw_offer", ({ gameId, color }: { gameId: string; color: "w" | "b" }) => {
    const room = liveGames.get(gameId);
    if (!room || room.state.status !== "LIVE") return;
    const rolesMap = socket.data.gameRoles as Map<string, "w" | "b" | "spectator">;
    const role = rolesMap.get(gameId);
    if (role === "spectator") return;
    const offerColor = role === "w" || role === "b" ? role : color;
    room.drawOfferFrom = offerColor;
    io.to(`game:${gameId}`).emit("game:draw_offered", { from: offerColor });
  });

  socket.on("game:draw_accept", ({ gameId }: { gameId: string }) => {
    const room = liveGames.get(gameId);
    if (!room || room.state.status !== "LIVE") return;
    const rolesMap = socket.data.gameRoles as Map<string, "w" | "b" | "spectator">;
    if (rolesMap.get(gameId) === "spectator") return;
    room.state = {
      ...room.state,
      status: "COMPLETED",
      isDraw: true,
      result: room.state.isArmageddon ? "0-1" : "1/2-1/2",
      resultReason: room.state.isArmageddon ? "Draw in Armageddon (Black wins)" : "Draw agreed",
    };
    io.to(`game:${gameId}`).emit("game:state", { state: room.state });
    setUserGameStatus(room.whiteId, "ONLINE");
    setUserGameStatus(room.blackId, "ONLINE");
    persistGameAsync(room);
    void applyRatingsIfNeeded(room);
  });

  socket.on("game:takeback_request", ({ gameId, color }: { gameId: string; color: "w" | "b" }) => {
    const room = liveGames.get(gameId);
    if (!room || room.state.status !== "LIVE" || !room.state.allowTakeback || room.state.moves.length === 0) return;
    const rolesMap = socket.data.gameRoles as Map<string, "w" | "b" | "spectator">;
    const role = rolesMap.get(gameId);
    if (role === "spectator") return;
    const reqColor = role === "w" || role === "b" ? role : color;
    room.takebackFrom = reqColor;
    io.to(`game:${gameId}`).emit("game:takeback_requested", { from: reqColor });
  });

  socket.on("game:takeback_accept", ({ gameId }: { gameId: string }) => {
    const room = liveGames.get(gameId);
    if (!room || room.state.status !== "LIVE" || !room.state.allowTakeback || !room.takebackFrom) return;
    const rolesMap = socket.data.gameRoles as Map<string, "w" | "b" | "spectator">;
    const role = rolesMap.get(gameId);
    if (role === "spectator" || role === room.takebackFrom) return;
    const undone = undoLastMove(room.state);
    if (!undone) return;
    room.state = undone;
    room.takebackFrom = null;
    room.lastMoveAt = Date.now();
    io.to(`game:${gameId}`).emit("game:state", { state: room.state });
    io.to(`game:${gameId}`).emit("game:takeback_resolved", { accepted: true });
    persistGameAsync(room);
  });

  socket.on("game:takeback_decline", ({ gameId }: { gameId: string }) => {
    const room = liveGames.get(gameId);
    if (!room) return;
    room.takebackFrom = null;
    io.to(`game:${gameId}`).emit("game:takeback_resolved", { accepted: false });
  });

  socket.on("game:chat", ({ gameId, sender, text }: { gameId: string; sender: string; text: string }) => {
    const room = liveGames.get(gameId);
    if (!room || !text.trim()) return;
    const rolesMap = socket.data.gameRoles as Map<string, "w" | "b" | "spectator">;
    const role = rolesMap.get(gameId);
    const label = role === "spectator" ? `${sender || "Guest"} (Spectator)` : sender || "Player";
    const msg = {
      id: crypto.randomUUID(),
      sender: label,
      text: text.trim().slice(0, 240),
      timestamp: new Date().toISOString(),
    };
    room.chat.push(msg);
    io.to(`game:${gameId}`).emit("game:chat_message", msg);
  });

  socket.on("disconnect", () => {
    const idx = matchmakingQueue.findIndex((q) => q.socketId === socket.id);
    if (idx >= 0) matchmakingQueue.splice(idx, 1);

    const rolesMap = socket.data.gameRoles as Map<string, "w" | "b" | "spectator"> | undefined;
    if (rolesMap) {
      for (const [gid, role] of rolesMap.entries()) {
        const room = liveGames.get(gid);
        if (!room) continue;
        if (role === "spectator") {
          if (room.spectators.delete(socket.id)) {
            io.to(`game:${gid}`).emit("game:spectator_count", { count: room.spectators.size });
          }
        } else if ((role === "w" || role === "b") && room.network?.[role]?.socketId === socket.id) {
          room.network[role] = {
            ...room.network[role],
            connected: false,
            disconnectedAt: Date.now(),
            socketId: null,
          };
          io.to(`game:${gid}`).emit("game:network", getRoomNetworkSnapshot(room));

          if (room.state.status === "LIVE") {
            if (!room.disconnectTimers) room.disconnectTimers = {};
            if (room.disconnectTimers[role]) clearTimeout(room.disconnectTimers[role]);
            room.disconnectTimers[role] = setTimeout(() => {
              const latest = liveGames.get(gid);
              if (!latest || latest.state.status !== "LIVE") return;
              if (latest.network?.[role]?.connected) return;
              latest.state = {
                ...latest.state,
                status: "COMPLETED",
                result: role === "w" ? "0-1" : "1-0",
                resultReason: `${role === "w" ? "White" : "Black"} disconnected (abandoned)`,
              };
              io.to(`game:${gid}`).emit("game:state", { state: latest.state });
              setUserGameStatus(latest.whiteId, "ONLINE");
              setUserGameStatus(latest.blackId, "ONLINE");
              persistGameAsync(latest);
              void applyRatingsIfNeeded(latest);
            }, 60_000);
          }
        }
      }
    }

    if (authUser?.userId) {
      const entry = onlineUsers.get(authUser.userId);
      if (entry) {
        entry.sockets.delete(socket.id);
        if (entry.sockets.size === 0) {
          onlineUsers.delete(authUser.userId);
          void notifyFriendsPresence(authUser.userId);
        }
      }
    }
  });
});

await registerLabRoutes(app, io);
await registerHandBrainRoutes(app, io);
await registerBughouseRoutes(app, io);
await registerMasterGamesRoutes(app);
await registerPuzzleRoutes(app);
await registerRepertoireRoutes(app);
await registerDnaAndCustomBotRoutes(app);
await registerPersonalPuzzleRoutes(app);
void ensurePuzzlesSeeded();
void ensureRepertoireTablesExist();
void ensureCustomBotsTableExist();
void ensurePersonalPuzzlesTableExist();

const PORT = Number(process.env.PORT || 4001);
await app.listen({ port: PORT, host: "0.0.0.0" });
