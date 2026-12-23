import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Socket } from "socket.io-client";

// Needs a disposable Postgres; the migrations create the tables. Never point it at real data.
const url = process.env.TEST_DATABASE_URL;
if (url) {
  if (!/@(localhost|127\.0\.0\.1)[:/]/.test(url)) throw new Error("TEST_DATABASE_URL must be a local database");
  process.env.DATABASE_URL = url;
}

describe.skipIf(!url)("with a database", async () => {
  if (!url) return;
  const { next, sleep, startServer } = await import("./helpers.js");
  let srv: Awaited<ReturnType<typeof startServer>>;
  const boot = async () => {
    srv = await startServer();
    await srv.bootstrap({ seedPuzzles: false });
  };
  beforeAll(async () => {
    await (await import("../src/db/migrate.js")).runMigrations();
    await boot();
  }, 30_000);
  afterAll(() => srv.stop());

  const run = Date.now().toString(36);
  async function user(name: string) {
    const username = `${name}_${run}`;
    const res = await srv.api("/api/auth/register", {
      body: { username, email: `${username}@example.test`, password: "correct horse" },
    });
    expect(res.status).toBe(200);
    return { username, token: res.body.token as string, id: res.body.user.id as string, code: res.body.user.friendCode as string };
  }
  type U = Awaited<ReturnType<typeof user>>;

  async function seat(u: U, gameId: string) {
    const s = await srv.client(u.token);
    const role = next(s, "game:role");
    s.emit("game:join", { gameId });
    return { s, role: (await role).role as "w" | "b" };
  }
  async function play(gameId: string, by: Record<"w" | "b", Socket>, ucis: string[], from = 0) {
    for (const [i, u] of ucis.entries()) {
      const ply = from + i + 1;
      const seen = next(by.w, "game:state", (m) => m.state.id === gameId && m.state.moves.length === ply);
      by[ply % 2 ? "w" : "b"].emit("game:move", { gameId, from: u.slice(0, 2), to: u.slice(2) });
      await seen;
    }
  }
  const FOOLS = ["f2f3", "e7e5", "g2g4", "d8h4"];
  const rating = async (u: U) =>
    (await srv.api("/api/auth/me", { token: u.token })).body.ratings.find((r: any) => r.category === "BLITZ");

  it("accounts: login ignores wildcards, hides emails, limits guessing", async () => {
    const a = await user("anna");
    expect((await srv.api("/api/auth/login", { body: { identifier: a.username.toUpperCase(), password: "correct horse" } })).status).toBe(200);
    expect((await srv.api("/api/auth/login", { body: { identifier: "%", password: "correct horse" } })).status).toBe(401);
    expect((await srv.api("/api/auth/login", { method: "POST" })).status).toBe(400);
    expect((await srv.api("/api/auth/register", { body: { username: a.username.toUpperCase(), email: "z@z.test", password: "correct horse" } })).status).toBe(409);
    const pub = (await srv.api(`/api/profile/${a.username}`)).body;
    expect(pub.user.email).toBeUndefined();
    expect((await srv.api("/api/profile/me", { token: a.token })).body.user.email).toContain("@");
    let last = 0;
    for (let i = 0; i < 9; i++) last = (await srv.api("/api/auth/login", { body: { identifier: a.username, password: "bad" } })).status;
    expect(last).toBe(429);
  });

  it("friends: request, accept, link and remove", async () => {
    const [a, b, c] = [await user("fa"), await user("fb"), await user("fc")];
    await srv.api("/api/friends/request", { token: a.token, body: { target: b.code } });
    const inc = (await srv.api("/api/friends", { token: b.token })).body.incoming[0];
    expect((await srv.api(`/api/friends/${inc.friendshipId}/respond`, { token: b.token, body: { action: "ACCEPT" } })).body.status).toBe("ACCEPTED");
    const link = await srv.api("/api/friends/link", { method: "POST", json: true, token: a.token });
    expect(link.status).toBe(200);
    expect((await srv.api(`/api/friends/link/${link.body.code}/accept`, { method: "POST", json: true, token: c.token })).status).toBe(200);
    const { friends } = (await srv.api("/api/friends", { token: a.token })).body;
    expect(friends).toHaveLength(2);
    expect((await srv.api(`/api/friends/${friends[0].friendshipId}`, { method: "DELETE", json: true, token: a.token })).status).toBe(200);
    expect((await srv.api("/api/friends/not-a-uuid", { method: "DELETE", token: a.token })).status).toBe(400);
  });

  it("a rated game saves both players, moves and ratings exactly once", async () => {
    const [a, b] = [await user("ra"), await user("rb")];
    // Black creates: White joining later used to be lost from the saved game.
    const { body } = await srv.api("/api/games/challenge", { token: b.token, body: { color: "b", baseSeconds: 300 } });
    const black = await seat(b, body.gameId);
    const white = await seat(a, body.gameId);
    expect([white.role, black.role]).toEqual(["w", "b"]);
    const rated = next(white.s, "game:ratings");
    await play(body.gameId, { w: white.s, b: black.s }, FOOLS);
    expect((await rated).b.after).toBeGreaterThan(1200);
    await sleep(100);
    const [ra, rb] = [await rating(a), await rating(b)];
    expect([ra.gamesPlayed, ra.losses, rb.gamesPlayed, rb.wins]).toEqual([1, 1, 1, 1]);

    const match = (await srv.api(`/api/profile/${a.username}`)).body.recentMatches[0];
    expect(match).toMatchObject({ whiteId: a.id, blackId: b.id, whiteName: a.username, result: "0-1", movesCount: 4 });

    // Only a participant may save the analysis, once, and never with more moves than were played.
    const path = `/api/games/${body.gameId}/analysis`;
    const claim = { whiteAccuracy: 20, blackAccuracy: 99, blackCounts: { BRILLIANT: 9999 } };
    expect((await srv.api(path, { body: claim })).status).toBe(403);
    expect((await srv.api(path, { body: claim, token: b.token })).body.persisted).toBe(true);
    expect((await srv.api(path, { body: claim, token: b.token })).body.alreadySaved).toBe(true);
    expect((await srv.api(`/api/profile/${b.username}`)).body.stats.brilliantCount).toBe(2);
  });

  it("a restart keeps the game, both guests' seats and the clocks", async () => {
    const { body } = await srv.api("/api/games/challenge", { body: { color: "w", guestId: "g-one", playerName: "Ann", baseSeconds: 300, variant: "crazyhouse" } });
    const join = async (guestId: string, playerName: string) => {
      const s = await srv.client();
      const role = next(s, "game:role");
      s.emit("game:join", { gameId: body.gameId, guestId, playerName });
      return { s, role: (await role).role };
    };
    const [w, b] = [await join("g-one", "Ann"), await join("g-two", "Bob")];
    await play(body.gameId, { w: w.s, b: b.s }, ["e2e4", "d7d5", "e4d5"]);
    await srv.stop();
    await boot();

    const before = (await srv.api(`/api/games/${body.gameId}`)).body.state;
    expect([before.status, before.moves.length]).toEqual(["LIVE", 3]);
    await sleep(600);
    expect((await srv.api("/api/games/active?guestId=g-two")).body.activeGame.color).toBe("b");
    const b2 = await join("g-two", "Bob");
    const w2 = await join("g-one", "Ann");
    expect([w2.role, b2.role]).toEqual(["w", "b"]);
    const now = (await srv.api(`/api/games/${body.gameId}`)).body.state;
    // The downtime itself is not charged to the player to move.
    expect(before.blackTimeMs - now.blackTimeMs).toBeLessThan(400);
    await play(body.gameId, { w: w2.s, b: b2.s }, ["d8d5"], 3);
  }, 30_000);

  it("a 2v2 room survives a restart", async () => {
    const { body } = await srv.api("/api/bughouse/rooms", { body: { playerId: "bh-g", playerName: "Ann" } });
    await sleep(100);
    await srv.stop();
    await boot();
    const res = await srv.api("/api/bughouse/join-code", { body: { code: body.room.inviteCode } });
    expect(res.body.room.seats.aWhite.name).toBe("Ann");
  }, 30_000);

  it("a Swiss tournament runs from first pairing to final standings", async () => {
    const us = [await user("t1"), await user("t2"), await user("t3")];
    expect((await srv.api("/api/tournaments", { body: { name: "x" } })).status).toBe(401);
    const created = await srv.api("/api/tournaments", { token: us[0]!.token, body: { name: "Cup", format: "SWISS", rounds: 5 } });
    const id = created.body.tournament.id;
    for (const u of [...us, us[0]!]) await srv.api(`/api/tournaments/${id}/join`, { method: "POST", token: u.token });
    expect((await srv.api(`/api/tournaments/${id}`)).body.tournament.players).toHaveLength(3);
    expect((await srv.api(`/api/tournaments/${id}/start`, { method: "POST", token: us[1]!.token })).status).toBe(403);
    expect((await srv.api(`/api/tournaments/${id}/start`, { method: "POST", token: us[0]!.token })).status).toBe(200);
    for (let round = 1; round <= 3; round++) {
      const t = (await srv.api(`/api/tournaments/${id}`)).body.tournament;
      expect([t.status, t.round, t.rounds]).toEqual(["LIVE", round, 3]);
      const g = t.games.find((x: any) => x.round === round && x.gameId);
      const [w, b] = [us.find((u) => u.username === g.white)!, us.find((u) => u.username === g.black)!];
      const [ws, bs] = [await seat(w, g.gameId), await seat(b, g.gameId)];
      await play(g.gameId, { w: ws.s, b: bs.s }, FOOLS);
      await sleep(300);
    }
    const done = (await srv.api(`/api/tournaments/${id}`)).body.tournament;
    expect(done.status).toBe("COMPLETED");
    expect(done.players.reduce((n: number, p: any) => n + p.score, 0)).toBe(6);
  }, 30_000);

  it("puzzles: only the first attempt is rated and absurd rush scores are refused", async () => {
    const u = await user("pz");
    const { db } = await import("../src/db/index.js");
    const { sql } = await import("drizzle-orm");
    const { ensurePuzzlesSeeded } = await import("../src/puzzles/importLichessCsv.js");
    await ensurePuzzlesSeeded();
    const [p] = (await db!.execute(sql`select id from puzzles limit 1`)).rows as Array<{ id: string }>;
    const first = await srv.api(`/api/puzzles/${p!.id}/attempt`, { token: u.token, body: { solved: true } });
    const again = await srv.api(`/api/puzzles/${p!.id}/attempt`, { token: u.token, body: { solved: true } });
    expect(first.body.delta).toBeGreaterThan(0);
    expect(again.body.delta).toBe(0);
    expect((await srv.api("/api/puzzles/rush/finish", { body: { mode: "RUSH_3M", score: 400, durationMs: 1000 } })).status).toBe(400);
    expect((await srv.api("/api/puzzles/rush/finish", { body: { mode: "RUSH_3M", score: 12, durationMs: 170000 } })).status).toBe(200);
  }, 30_000);

  it("chess lab: battles, tournaments, standings and disagreements are checked and saved", async () => {
    const u = await user("lab");
    const other = await user("lab2");
    const mate = "1. f3 e5 2. g4 Qh4#";
    const battle = (body: object) => srv.api("/api/lab/battles", { token: u.token, body });
    const game = { whiteModelId: "stockfish-wasm:0", blackModelId: "stockfish-wasm", result: "0-1", pgn: mate };
    expect((await battle(game)).body.status).toBe("COMPLETED");
    for (const bad of [{ result: "1-0" }, { pgn: "" }, { pgn: "1. e5" }, { whiteModelId: "<b>x</b>" }]) {
      expect((await battle({ ...game, ...bad })).status).toBe(400);
    }

    const models = ["stockfish-wasm", "stockfish-wasm:0"];
    const t = (await srv.api("/api/lab/tournaments", { token: u.token, body: { name: "Cup", modelIds: models } })).body;
    expect(t.pairings).toHaveLength(2);
    const play = (index: number, body: object = {}, token = u.token) =>
      srv.api(`/api/lab/tournaments/${t.id}/games`, { token, body: { index, pgn: mate, result: "0-1", ...body } });
    expect((await play(0, {}, other.token)).status).toBe(403);
    expect((await play(9)).status).toBe(400);
    const both = await Promise.all([play(0), play(0)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await play(1)).body.status).toBe("COMPLETED");
    const saved = (await srv.api("/api/lab/tournaments")).body.tournaments.find((x: any) => x.id === t.id);
    // Black won both games and each model had Black once.
    expect(saved.players.map((p: any) => [p.score, p.wins, p.losses])).toEqual([[1, 1, 1], [1, 1, 1]]);
    const board = (await srv.api("/api/lab/leaderboard")).body.leaderboard;
    expect(board.find((x: any) => x.modelId === "stockfish-wasm").games).toBeGreaterThanOrEqual(3);

    const start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    const result = (modelId: string, selectedMoveUci: string, cp: number) => ({ modelId, selectedMoveUci, cp, status: "OK" });
    const send = (results: object[]) => srv.api("/api/lab/disagreements", { body: { fen: start, results } });
    expect((await send([result("stockfish-wasm", "e2e4", 30), result("lichess-cloud", "e2e4", 20)])).status).toBe(400);
    expect((await send([result("stockfish-wasm", "e2e4", 30), result("lichess-cloud", "e2e5", 20)])).status).toBe(400);
    for (let i = 0; i < 2; i++) {
      expect((await send([result("stockfish-wasm", "e2e4", 30), result("lichess-cloud", "d2d4", 20)])).body.saved).toBe(true);
    }
    const list = (await srv.api("/api/lab/disagreements")).body.disagreements.filter((d: any) => d.fen === start);
    expect(list).toHaveLength(1);
    expect(list[0].maxEvalDeltaCp).toBe(10);
  }, 30_000);
});
