import crypto from "node:crypto";
import type { FastifyInstance } from "fastify";
import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { buildGamePgn } from "@chess7/chess-engine";
import { db } from "../db/index.js";
import { friendLinks, friendships, games, ratings, users } from "../db/schema.js";
import { splitStoredState } from "../game/store.js";
import { getAuthUser, hashPassword, signToken, verifyPassword } from "../lib/auth.js";
import { clientIp, createRateLimiter, equalsIgnoreCase, isUuid, str } from "../lib/http.js";
import { computeLevelFromXp, getLevelTitle } from "../lib/xp.js";
import type { Presence } from "../presence.js";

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
  return `CH7-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
}

export function registerAccountRoutes(app: FastifyInstance, presence: Presence): void {
  const registerLimiter = createRateLimiter(10, 60 * 60_000);
  const ipFailures = createRateLimiter(40, 10 * 60_000);
  const accountFailures = createRateLimiter(8, 10 * 60_000);

  // Auth
  app.post("/api/auth/register", async (req, reply) => {
    if (!db) return reply.code(503).send({ error: "Database not configured" });
    if (!registerLimiter.allow(clientIp(req))) {
      return reply.code(429).send({ error: "Too many new accounts from this network. Please try again later." });
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const username = str(body.username, 60);
    const email = str(body.email, 254).toLowerCase();
    const password = typeof body.password === "string" ? body.password : "";
    if (!/^[\p{L}\p{N}_.-]{3,24}$/u.test(username)) {
      return reply.code(400).send({
        error: "Username must be 3-24 characters: letters, numbers, dot, dash or underscore",
      });
    }
    // "/api/profile/me" means the signed-in player, so nobody can be called that.
    if (/^(me|guest|chess7|admin)$/i.test(username)) {
      return reply.code(409).send({ error: "That username is reserved" });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return reply.code(400).send({ error: "Enter a valid email address" });
    }
    if (password.length < 8 || password.length > 200) {
      return reply.code(400).send({ error: "Password must be at least 8 characters" });
    }
    const taken = await db
      .select({ id: users.id })
      .from(users)
      .where(or(eq(users.email, email), equalsIgnoreCase(users.username, username)))
      .limit(1);
    if (taken.length > 0) {
      return reply.code(409).send({ error: "Username or email is already registered" });
    }

    const passwordHash = await hashPassword(password);
    for (let attempt = 0; ; attempt++) {
      try {
        const created = await db.transaction(async (tx) => {
          const [row] = await tx
            .insert(users)
            .values({ username, email, friendCode: generateFriendCode(), passwordHash })
            .returning();
          await tx.insert(ratings).values(
            (["BULLET", "BLITZ", "RAPID", "CLASSICAL"] as const).map((category) => ({
              userId: row!.id,
              category,
            }))
          );
          return row!;
        });
        const token = signToken({ userId: created.id, username: created.username });
        return { token, user: safeUser(created) };
      } catch (err) {
        const e = err as { code?: string; constraint?: string };
        if (e.code !== "23505") throw err;
        if (e.constraint?.includes("friend_code") && attempt < 5) continue;
        return reply.code(409).send({ error: "Username or email is already registered" });
      }
    }
  });

  app.post("/api/auth/login", async (req, reply) => {
    if (!db) return reply.code(503).send({ error: "Database not configured" });
    const body = (req.body ?? {}) as Record<string, unknown>;
    // `usernameOrEmail` is what already-installed mobile builds send.
    const rawId = str(body.identifier ?? body.email ?? body.usernameOrEmail, 254);
    const password = typeof body.password === "string" ? body.password.slice(0, 200) : "";
    if (!rawId || !password) return reply.code(400).send({ error: "Missing credentials" });

    const keys = [`ip:${clientIp(req)}`, `id:${rawId.toLowerCase()}|${clientIp(req)}`] as const;
    if (ipFailures.isBlocked(keys[0]) || accountFailures.isBlocked(keys[1])) {
      return reply.code(429).send({ error: "Too many failed attempts. Please wait 10 minutes and try again." });
    }
    const [user] = await db
      .select()
      .from(users)
      .where(or(eq(users.email, rawId.toLowerCase()), equalsIgnoreCase(users.username, rawId)))
      .limit(1);
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      ipFailures.allow(keys[0]);
      accountFailures.allow(keys[1]);
      return reply.code(401).send({ error: "Invalid username/email or password" });
    }
    accountFailures.reset(keys[1]);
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
    const body = (req.body ?? {}) as Record<string, unknown>;
    const preferredTheme = str(body.preferredTheme, 40);
    const preferredPieceSet = str(body.preferredPieceSet, 40);
    const preferredSound = str(body.preferredSound, 40);
    if (!preferredTheme && !preferredPieceSet && !preferredSound) {
      return reply.code(400).send({ error: "Nothing to update" });
    }
    const [updated] = await db
      .update(users)
      .set({
        ...(preferredTheme ? { preferredTheme } : {}),
        ...(preferredPieceSet ? { preferredPieceSet } : {}),
        ...(preferredSound ? { preferredSound } : {}),
      })
      .where(eq(users.id, auth.userId))
      .returning();
    if (!updated) return reply.code(401).send({ error: "User not found" });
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
        const pres = presence.get(u.id);
        friends.push({
          friendshipId: r.id,
          id: u.id,
          username: u.username,
          friendCode: u.friendCode,
          status: pres.status,
          gameId: pres.gameId,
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
    const target = str((req.body as { target?: unknown } | undefined)?.target, 100);
    if (!target) return reply.code(400).send({ error: "Enter a User ID, Friend Code, or Username" });

    const [targetUser] = await db
      .select()
      .from(users)
      .where(
        isUuid(target)
          ? eq(users.id, target)
          : or(equalsIgnoreCase(users.friendCode, target), equalsIgnoreCase(users.username, target))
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
        presence.emitToUser(targetUser.id, "friend:accepted", { byUserId: auth.userId, byUsername: auth.username });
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

    presence.emitToUser(targetUser.id, "friend:request_received", {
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
    const body = (req.body ?? {}) as { action?: string };
    const action = str(body.action, 10).toLowerCase();
    if (action !== "accept" && action !== "decline") {
      return reply.code(400).send({ error: "action must be accept or decline" });
    }
    const [row] = await db.select().from(friendships).where(eq(friendships.id, id)).limit(1);
    if (!row || row.addresseeId !== auth.userId || row.status !== "PENDING") {
      return reply.code(404).send({ error: "Friend request not found" });
    }
    const nextStatus = action === "accept" ? "ACCEPTED" : "DECLINED";
    await db.update(friendships).set({ status: nextStatus, updatedAt: new Date() }).where(eq(friendships.id, id));
    if (nextStatus === "ACCEPTED") {
      presence.emitToUser(row.requesterId, "friend:accepted", { byUserId: auth.userId, byUsername: auth.username });
      void presence.notifyFriends(auth.userId);
      void presence.notifyFriends(row.requesterId);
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
    const otherId = row.requesterId === auth.userId ? row.addresseeId : row.requesterId;
    presence.emitToUser(otherId, "friend:removed", { byUserId: auth.userId });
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

    if (existing?.status === "ACCEPTED") {
      // Opening the link twice should not use up another of its places.
    } else {
      // Claim a place atomically so two people cannot share the last one.
      const claimed = await db
        .update(friendLinks)
        .set({ uses: sql`${friendLinks.uses} + 1` })
        .where(and(eq(friendLinks.id, link.id), sql`${friendLinks.uses} < ${friendLinks.maxUses}`))
        .returning({ id: friendLinks.id });
      if (claimed.length === 0) {
        return reply.code(404).send({ error: "Friend invite link is invalid or expired" });
      }
      if (existing) {
        await db
          .update(friendships)
          .set({ status: "ACCEPTED", updatedAt: new Date() })
          .where(eq(friendships.id, existing.id));
      } else {
        await db.insert(friendships).values({
          requesterId: link.creatorId,
          addresseeId: auth.userId,
          status: "ACCEPTED",
        });
      }
    }

    const [creator] = await db.select().from(users).where(eq(users.id, link.creatorId)).limit(1);
    presence.emitToUser(link.creatorId, "friend:accepted", { byUserId: auth.userId, byUsername: auth.username });
    void presence.notifyFriends(auth.userId);
    void presence.notifyFriends(link.creatorId);

    return {
      ok: true,
      friend: creator ? { id: creator.id, username: creator.username, friendCode: creator.friendCode } : null,
    };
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
      [targetUser] = await db
        .select()
        .from(users)
        .where(
          isUuid(target)
            ? eq(users.id, target)
            : or(equalsIgnoreCase(users.friendCode, target), equalsIgnoreCase(users.username, target))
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

    const viewerH2H = {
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

    const pres = presence.get(targetUser.id);
    const isSelf = auth?.userId === targetUser.id;
    const { email, ...publicUser } = safeUser(targetUser);

    return {
      user: {
        ...publicUser,
        // An email address is only ever shown to its owner.
        ...(isSelf ? { email } : {}),
        presenceStatus: pres.status,
        currentGameId: pres.gameId ?? null,
      },
      isSelf,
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
        const { state } = splitStoredState(g.stateJson);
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
          pgn: state ? buildGamePgn(state) : "",
          movesCount: state?.moves?.length ?? 0,
          createdAt: g.createdAt,
        };
      }),
    };
  });
}
