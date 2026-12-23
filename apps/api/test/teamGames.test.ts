import { afterAll, beforeAll, describe, expect, it } from "vitest";
delete process.env.DATABASE_URL;
const { next, sleep, startServer } = await import("./helpers.js");
const { chargeHandBrainClock, createHandBrainRoom, applyBrainPick, applyHandMove } = await import("../src/handBrain/routes.js");
const { chargeBughouseClocks, createBughouseRoom } = await import("../src/bughouse/routes.js");

let srv: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => void (srv = await startServer()));
afterAll(() => srv.stop());

const GAMES = [
  { prefix: "bh", path: "bughouse", seats: ["aWhite", "aBlack", "bBlack", "bWhite"] },
  { prefix: "hb", path: "hand-brain", seats: ["wBrain", "wHand", "bBrain", "bHand"] },
] as const;

describe.each(GAMES)("$path rooms", ({ prefix, path, seats }) => {
  it("bots keep playing on their own once a match starts", async () => {
    const { body } = await srv.api(`/api/${path}/rooms`, { body: { playerId: "sec-1", playerName: "Ann", preferredSeat: seats[1] } });
    const s = await srv.client();
    s.emit(`${prefix}:join_room`, { roomId: body.room.id, playerId: "sec-1" });
    await next(s, `${prefix}:state`);
    const count = (r: any) => (prefix === "bh" ? r.movesB.length : r.moves.length);
    s.emit(`${prefix}:start`, { roomId: body.room.id });
    if (prefix === "hb") {
      // Ann is White's Hand: her bot Brain picks, she moves, then both black bots reply.
      const picked = await next(s, "hb:state", (r) => r.phase === "HAND");
      const from = picked.highlightedSquares[0];
      const { getFilteredLegalDestsForPieceType } = await import("@chess7/chess-engine");
      const to = getFilteredLegalDestsForPieceType(picked.fen, picked.selectedPieceType).get(from)![0];
      s.emit("hb:hand_move", { roomId: body.room.id, playerId: "sec-1", from, to });
      await next(s, "hb:state", (r) => count(r) >= 2 && r.turn === "w", 8000);
    } else {
      await next(s, "bh:state", (r) => count(r) >= 3, 12_000);
    }
  }, 20_000);

  it("hides guests' private ids and refuses anyone using somebody else's", async () => {
    const { body } = await srv.api(`/api/${path}/rooms`, { body: { playerId: "top-secret", playerName: "Ann" } });
    const id = body.room.id;
    const [owner, spy] = [await srv.client(), await srv.client()];
    const mine = next(owner, `${prefix}:state`);
    owner.emit(`${prefix}:join_room`, { roomId: id, playerId: "top-secret" });
    expect(JSON.stringify(await mine)).toContain("top-secret");
    const theirs = next(spy, `${prefix}:state`);
    spy.emit(`${prefix}:join_room`, { roomId: id, playerId: "spy" });
    const seen = await theirs;
    expect(JSON.stringify(seen)).not.toContain("top-secret");
    expect(JSON.stringify((await srv.api(`/api/${path}/rooms/${id}`)).body)).not.toContain("top-secret");

    const publicId = seen.seats[seats[0]].playerId;
    spy.emit(`${prefix}:start`, { roomId: id, playerId: publicId });
    spy.emit(`${prefix}:fill_bots`, { roomId: id });
    spy.emit(`${prefix}:claim_seat`, { roomId: id, seat: seats[0], playerId: "spy", name: "Spy" });
    await sleep(150);
    const { room } = (await srv.api(`/api/${path}/rooms/${id}`)).body;
    expect(room.status).toBe("WAITING");
    expect(room.seats[seats[0]].name).toBe("Ann");
    expect(room.seats[seats[1]]).toBeNull();
  });

  it("the queue starts a match for four players, and leaving it works", async () => {
    const people = await Promise.all([0, 1, 2, 3, 4].map(() => srv.client()));
    const join = (i: number) =>
      srv.api(`/api/${path}/queue`, { body: { playerId: `${path}-q${i}`, playerName: "Player 7", socketId: people[i]!.id } });
    expect((await srv.api(`/api/${path}/queue`, { body: { playerId: "z" } })).status).toBe(409);
    await join(4);
    await srv.api(`/api/${path}/queue/leave`, { body: { playerId: `${path}-q4` } });
    const found = Promise.all([0, 1, 2, 3].map((i) => next(people[i]!, `${prefix}:matched`)));
    for (const i of [0, 1, 2]) expect((await join(i)).body.matched).toBe(false);
    expect((await join(3)).body.matched).toBe(true);
    const seatsTaken = (await found).map((m) => m.seat);
    expect(new Set(seatsTaken).size).toBe(4);
  });
});

describe("team clocks", () => {
  const seat = (id: string, isBot = false) => ({ playerId: id, name: id, rating: 1200, isBot });

  it("Bughouse: the clock that runs out first loses", () => {
    const room = createBughouseRoom({ baseSeconds: 60 });
    room.status = "LIVE";
    room.clocks.aWhiteMs = 900;
    room.clocks.bWhiteMs = 300;
    chargeBughouseClocks(room, room.clocks.lastTickAt + 2000);
    expect([room.status, room.winnerTeam, room.decidedOnBoard]).toEqual(["COMPLETED", "A", "B"]);
  });

  it("Hand & Brain: the Hand is freed under 10 seconds and cannot move after the flag", () => {
    const room = createHandBrainRoom({ baseSeconds: 60 });
    room.seats = { wBrain: seat("wb"), wHand: seat("wh"), bBrain: seat("bb"), bHand: seat("bh") };
    room.status = "LIVE";
    room.whiteTimeMs = 11_000;
    chargeHandBrainClock(room, room.lastTickAt + 2000);
    expect(room.phase).toBe("HAND");
    room.lastTickAt = Date.now() - 20_000;
    expect(applyHandMove(room, "wh", "e2", "e4").ok).toBe(false);
    expect([room.status, room.result]).toEqual(["COMPLETED", "0-1"]);
  });

  it("Hand & Brain: threefold repetition is a draw and the PGN has every move", () => {
    const room = createHandBrainRoom({ baseSeconds: 600 });
    room.seats = { wBrain: seat("wb"), wHand: seat("wh"), bBrain: seat("bb"), bHand: seat("bh") };
    room.status = "LIVE";
    for (const m of ["g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6", "f3g1", "f6g8"]) {
      const t = room.turn;
      expect(applyBrainPick(room, `${t}b`, "n").ok).toBe(true);
      expect(applyHandMove(room, `${t}h`, m.slice(0, 2), m.slice(2)).ok).toBe(true);
    }
    expect([room.status, room.result, room.resultReason]).toEqual(["COMPLETED", "1/2-1/2", "Threefold Repetition"]);
    expect(room.pgn).toContain("4. Ng1 Ng8");
  });
});
