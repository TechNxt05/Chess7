import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Socket } from "socket.io-client";
import { getDropDests, getLegalDestsMap, VARIANT_META, type Chess7GameState, type ChessVariant } from "@chess7/chess-engine";

process.env.GAME_DISCONNECT_GRACE_MS = "3000";
process.env.GAME_FIRST_MOVE_MS = "1500";
delete process.env.DATABASE_URL;
const { next, sleep, startServer } = await import("./helpers.js");

let srv: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => void (srv = await startServer()));
afterAll(() => srv.stop());

type StateMsg = { state: Chess7GameState; drawOfferFrom: string | null; takebackFrom: string | null; paused: boolean };
let n = 0;

async function newGame(settings: Record<string, unknown> = {}) {
  const [g1, g2] = [`secret-${++n}`, `secret-${++n}`];
  const { body, status } = await srv.api("/api/games/challenge", {
    body: { color: "w", playerName: "Ann", guestId: g1, baseSeconds: 60, incrementSeconds: 0, ...settings },
  });
  expect(status).toBe(200);
  const id = body.gameId as string;
  const [white, black] = [await srv.client(), await srv.client()];
  const r1 = next(white, "game:role");
  white.emit("game:join", { gameId: id, guestId: g1, playerName: "Ann" });
  expect((await r1).role).toBe("w");
  const r2 = next(black, "game:role");
  const live = next<StateMsg>(white, "game:state", (m) => m.state.status === "LIVE");
  black.emit("game:join", { gameId: id, guestId: g2, playerName: "Bob" });
  expect((await r2).role).toBe("b");
  return { id, white, black, g1, g2, state: (await live).state };
}
type Game = Awaited<ReturnType<typeof newGame>>;

async function move(g: Game, uci: string, extra: Record<string, unknown> = {}) {
  const s: Socket = g.state.turn === "w" ? g.white : g.black;
  const other = s === g.white ? g.black : g.white;
  const ply = g.state.moves.length + 1;
  const seen = Promise.all([s, other].map((x) => next<StateMsg>(x, "game:state", (m) => m.state.moves.length === ply)));
  s.emit("game:move", { gameId: g.id, from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4], ...extra });
  const [a, b] = await seen;
  expect(a!.state.fen).toBe(b!.state.fen);
  g.state = a!.state;
  return a!;
}

describe("live 1v1 games", () => {
  it.each(Object.keys(VARIANT_META) as ChessVariant[])("%s: two players can play move after move", async (variant) => {
    const g = await newGame({ variant });
    for (let i = 0; i < 24 && g.state.status === "LIVE"; i++) {
      const drop = getDropDests(variant, g.state.fen, "pawn")[0];
      if (drop) {
        await move(g, `  ${drop}`, { from: "", drop: "pawn" });
        continue;
      }
      const options = [...getLegalDestsMap(variant, g.state.fen)].flatMap(([f, ts]) => ts.map((t) => f + t));
      const capture = options.find((u) => variant === "crazyhouse" && g.state.fen.includes("[]") && i > 3 && u[0] !== u[2]);
      await move(g, `${capture ?? options[(i * 7 + 3) % options.length]!}q`);
    }
    expect(g.state.moves.length).toBeGreaterThan(5);
    const again = await srv.api(`/api/games/${g.id}`);
    expect(again.body.state.fen).toBe(g.state.fen);
  });

  it("Armageddon: Black has less time and wins an agreed draw", async () => {
    const g = await newGame({ isArmageddon: true, baseSeconds: 300 });
    expect(g.state.blackTimeMs).toBe(240_000);
    g.white.emit("game:draw_offer", { gameId: g.id });
    await next(g.black, "game:draw_offered");
    const end = next<StateMsg>(g.white, "game:state", (m) => m.state.status === "COMPLETED");
    g.black.emit("game:draw_accept", { gameId: g.id });
    expect((await end).state.result).toBe("0-1");
  });

  it("shows the thinking time already used to anyone who joins or refreshes", async () => {
    const g = await newGame();
    await move(g, "e2e4");
    await sleep(700);
    const res = await srv.api(`/api/games/${g.id}`);
    expect(res.body.state.blackTimeMs).toBeLessThan(59_400);
    expect(res.body.state.blackTimeMs).toBeGreaterThan(58_000);
    expect(res.body.state.whiteTimeMs).toBe(60_000);
  });

  it("the server flags a player by itself, even with nobody connected", async () => {
    const g = await newGame({ baseSeconds: 10 });
    await move(g, "e2e4");
    srv.service.rooms.get(g.id)!.state.blackTimeMs = 400;
    await move(g, "e7e5");
    srv.service.rooms.get(g.id)!.state.whiteTimeMs = 500;
    srv.service.rooms.get(g.id)!.state.blackTimeMs = 500;
    await move(g, "g1f3");
    g.white.disconnect();
    g.black.disconnect();
    await sleep(900);
    const { state } = srv.service.rooms.get(g.id)!;
    expect([state.status, state.result, state.blackTimeMs]).toEqual(["COMPLETED", "1-0", 0]);
  });

  it("aborts when White never makes the first move", async () => {
    const g = await newGame();
    const end = await next<StateMsg>(g.black, "game:state", (m) => m.state.status === "ABORTED");
    expect(end.state.result).toBe("*");
  });

  it("a player who leaves loses after the grace period, and can return before it", async () => {
    const g = await newGame();
    for (const u of ["e2e4", "e7e5"]) await move(g, u);
    g.black.disconnect();
    await sleep(500);
    const back = await srv.client();
    const role = next(back, "game:role");
    back.emit("game:join", { gameId: g.id, guestId: g.g2, playerName: "Bob" });
    expect((await role).role).toBe("b");
    await sleep(3000);
    expect(srv.service.rooms.get(g.id)!.state.status).toBe("LIVE");
    back.disconnect();
    const end = await next<StateMsg>(g.white, "game:state", (m) => m.state.status === "COMPLETED", 5000);
    expect([end.state.result, end.state.resultReason]).toEqual(["1-0", "Bob left the game"]);
  });

  it("strangers cannot move, resign, take a seat or answer offers", async () => {
    const g = await newGame();
    await move(g, "e2e4");
    const spy = await srv.client();
    spy.emit("game:move", { gameId: g.id, from: "e7", to: "e5" });
    await next(spy, "game:rejected");
    const role = next(spy, "game:role");
    spy.emit("game:join", { gameId: g.id, playerName: "Bob", guestId: "someone-else", color: "b", userId: "x" });
    expect((await role).role).toBe("spectator");
    for (const e of ["game:resign", "game:abort", "game:flag", "game:draw_accept", "game:takeback_accept", "game:rematch"]) {
      spy.emit(e, { gameId: g.id, color: "b" });
    }
    await sleep(150);
    expect(srv.service.rooms.get(g.id)!.state.status).toBe("LIVE");
    expect(srv.service.rooms.get(g.id)!.state.moves).toHaveLength(1);
  });

  it("nobody can accept their own draw or takeback offer, and declining works", async () => {
    const g = await newGame({ allowTakeback: true });
    for (const u of ["e2e4", "e7e5", "g1f3"]) await move(g, u);
    g.white.emit("game:draw_offer", { gameId: g.id });
    await next(g.black, "game:draw_offered");
    g.white.emit("game:draw_accept", { gameId: g.id });
    const declined = next(g.white, "game:draw_declined");
    g.black.emit("game:draw_decline", { gameId: g.id });
    await declined;
    expect(srv.service.rooms.get(g.id)!.state.status).toBe("LIVE");

    // Black asks after White already replied, so both moves come back.
    g.black.emit("game:takeback_request", { gameId: g.id });
    await next(g.white, "game:takeback_requested");
    g.black.emit("game:takeback_accept", { gameId: g.id });
    const undone = next<StateMsg>(g.black, "game:state", (m) => m.state.moves.length === 1);
    g.white.emit("game:takeback_accept", { gameId: g.id });
    expect((await undone).state.turn).toBe("b");
  });

  it("an illegal move is refused and the real position is sent back", async () => {
    const g = await newGame();
    const err = next(g.white, "game:rejected");
    const fix = next<StateMsg>(g.white, "game:state");
    g.white.emit("game:move", { gameId: g.id, from: "e2", to: "e5" });
    expect((await err).error).toBe("Illegal move");
    expect((await fix).state.moves).toHaveLength(0);
  });

  it("rematch swaps colours and seats both players", async () => {
    const g = await newGame();
    await move(g, "e2e4");
    g.black.emit("game:resign", { gameId: g.id });
    await next<StateMsg>(g.white, "game:state", (m) => m.state.status === "COMPLETED");
    g.white.emit("game:rematch", { gameId: g.id });
    await next(g.black, "game:rematch_offered");
    const ready = Promise.all([next(g.white, "game:rematch_ready"), next(g.black, "game:rematch_ready")]);
    g.black.emit("game:rematch", { gameId: g.id });
    const [w, b] = await ready;
    expect([w.color, b.color]).toEqual(["b", "w"]);
    const moved = next<StateMsg>(g.white, "game:state", (m) => m.state.id === w.gameId && m.state.moves.length === 1);
    g.black.emit("game:move", { gameId: w.gameId, from: "d2", to: "d4" });
    await moved;
  });
});

describe("matchmaking", () => {
  const settings = { variant: "standard", baseSeconds: 180, incrementSeconds: 2 };
  it("gives two guests with the same name opposite colours", async () => {
    const [a, b] = [await srv.client(), await srv.client()];
    const found = Promise.all([next(a, "match:found"), next(b, "match:found")]);
    a.emit("queue:join", { ...settings, playerName: "Player 7", guestId: "qa" });
    b.emit("queue:join", { ...settings, playerName: "Player 7", guestId: "qb" });
    const [x, y] = await found;
    expect([x.color, y.color].sort()).toEqual(["b", "w"]);
    expect(x.state.whiteName).not.toBe(x.state.blackName);
  });

  it("never pairs one person with themselves or across different settings", async () => {
    const [a, b, c] = [await srv.client(), await srv.client(), await srv.client()];
    let matched = 0;
    for (const s of [a, b, c]) s.on("match:found", () => matched++);
    a.emit("queue:join", { ...settings, guestId: "same" });
    b.emit("queue:join", { ...settings, guestId: "same" });
    c.emit("queue:join", { ...settings, isArmageddon: true, guestId: "other" });
    await sleep(200);
    expect(matched).toBe(0);
    for (const s of [a, b, c]) s.disconnect();
    await sleep(50);
  });
});

describe("robustness", () => {
  it("survives missing, wrong and hostile payloads on every event", async () => {
    const g = await newGame({ baseSeconds: 600 });
    const s = await srv.client();
    const events = [
      "match:invite", "match:invite_respond", "queue:join", "queue:leave", "game:join", "game:leave", "game:ping",
      "game:move", "game:resign", "game:abort", "game:flag", "game:draw_offer", "game:draw_accept", "game:draw_decline",
      "game:takeback_request", "game:takeback_accept", "game:takeback_decline", "game:rematch", "game:chat",
      ...["join_room", "claim_seat", "leave_seat", "fill_bots", "start", "rematch", "resign", "chat", "team_chat"].flatMap((e) => [`bh:${e}`, `hb:${e}`]),
      "bh:move", "hb:brain_select", "hb:hand_move", "hb:swap_roles", "tournaments:watch",
    ];
    for (const e of events) {
      s.emit(e);
      s.emit(e, null);
      s.emit(e, "x");
      s.emit(e, { gameId: g.id, roomId: 5, text: 1, from: {}, to: [], toUserId: {}, variant: "__proto__", drop: "constructor" });
    }
    await sleep(200);
    expect((await srv.api("/api/health")).body.ok).toBe(true);
  });

  it("refuses unknown variants and impossible positions, and accepts empty JSON bodies", async () => {
    expect((await srv.api("/api/games/challenge", { body: { variant: "toString" } })).status).toBe(400);
    expect((await srv.api("/api/games/challenge", { body: { initialFen: "nope" } })).status).toBe(400);
    expect((await srv.api("/api/games/challenge", { method: "POST", json: true })).status).toBe(200);
  });
});
