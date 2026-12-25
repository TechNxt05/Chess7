import { describe, expect, it } from "vitest";
import {
  applyBrainPick,
  applyHandMove,
  createHandBrainRoom,
  resetHandBrainRoom,
  setRoleSwitchEvery,
  type HandBrainRoomState,
} from "./routes.js";

type RoleSwitch = NonNullable<HandBrainRoomState["roleSwitch"]>;

function switchRoom(roleSwitch: RoleSwitch | null) {
  const room = createHandBrainRoom({ baseSeconds: 300, roleSwitch });
  const seat = (id: string) => ({ playerId: id, name: id, rating: 1200, isBot: false });
  room.seats = { wBrain: seat("w1"), wHand: seat("w2"), bBrain: seat("b1"), bHand: seat("b2") };
  room.status = "LIVE";
  return room;
}

/** Plays with whoever holds each role right now. */
function play(room: HandBrainRoomState, piece: "p" | "n" | "b" | "q", from: string, to: string) {
  const t = room.turn;
  expect(applyBrainPick(room, room.seats[`${t}Brain`]!.playerId, piece)).toEqual({ ok: true });
  expect(applyHandMove(room, room.seats[`${t}Hand`]!.playerId, from, to)).toEqual({ ok: true });
}

const brains = (room: HandBrainRoomState) => [room.seats.wBrain!.playerId, room.seats.bBrain!.playerId];

describe("Hand & Brain role switch", () => {
  it("switches both teams after the same number of their own moves, then back again", () => {
    const room = switchRoom({ mode: "same", w: 2, b: 2 });
    play(room, "n", "g1", "f3");
    play(room, "n", "g8", "f6");
    expect(brains(room)).toEqual(["w1", "b1"]);
    play(room, "p", "e2", "e3");
    expect(brains(room)).toEqual(["w2", "b1"]);
    play(room, "p", "e7", "e6");
    expect(brains(room)).toEqual(["w2", "b2"]);
    // The old Brain can no longer call pieces.
    expect(applyBrainPick(room, "w1", "p").ok).toBe(false);
    for (const [f, t] of [["a2", "a3"], ["a7", "a6"], ["b2", "b3"], ["b7", "b6"]]) play(room, "p", f!, t!);
    expect(brains(room)).toEqual(["w1", "b1"]);
    expect(room.moves.filter((m) => m.switchedRoles).map((m) => m.ply)).toEqual([3, 4, 7, 8]);
  });

  it("switches each team on its own number, and never in the classic game", () => {
    const line = [["a2", "a3"], ["a7", "a6"], ["b2", "b3"], ["b7", "b6"], ["c2", "c3"], ["c7", "c6"]];
    const room = switchRoom({ mode: "perTeam", w: 1, b: 3 });
    for (const [f, t] of line) play(room, "p", f!, t!);
    expect(room.moves.filter((m) => m.switchedRoles).map((m) => m.ply)).toEqual([1, 3, 5, 6]);
    expect(brains(room)).toEqual(["w2", "b2"]);

    const classic = switchRoom(null);
    for (const [f, t] of line) play(classic, "p", f!, t!);
    expect(brains(classic)).toEqual(["w1", "b1"]);
  });

  it("a rematch goes back to the starting roles, or swaps them when asked", () => {
    for (const swap of [false, true]) {
      const room = switchRoom({ mode: "perTeam", w: 1, b: 2 });
      play(room, "p", "f2", "f3");
      play(room, "p", "e7", "e5");
      play(room, "p", "g2", "g4");
      play(room, "p", "a7", "a6");
      play(room, "p", "a2", "a3");
      play(room, "q", "d8", "h4");
      expect(room.status).toBe("COMPLETED");
      expect(brains(room)).toEqual(["w2", "b2"]);
      resetHandBrainRoom(room, swap);
      expect(brains(room)).toEqual(swap ? ["w2", "b2"] : ["w1", "b1"]);
    }
  });

  it("does not switch on the move that ends the game", () => {
    const room = switchRoom({ mode: "same", w: 2, b: 2 });
    play(room, "p", "f2", "f3");
    play(room, "p", "e7", "e5");
    play(room, "p", "g2", "g4");
    play(room, "q", "d8", "h4");
    expect(room.status).toBe("COMPLETED");
    expect(brains(room)).toEqual(["w2", "b1"]);
  });

  it("each team sets its own number, only between games", () => {
    const room = switchRoom({ mode: "perTeam", w: 5, b: 5 });
    expect(setRoleSwitchEvery(room, "wHand", "w", 3).ok).toBe(false);
    room.status = "WAITING";
    expect(setRoleSwitchEvery(room, "wHand", "w", 3).ok).toBe(true);
    expect(setRoleSwitchEvery(room, "wHand", "b", 9).ok).toBe(false);
    expect(setRoleSwitchEvery(room, "bBrain", "b", 999).ok).toBe(true);
    expect(room.roleSwitch).toEqual({ mode: "perTeam", w: 3, b: 50 });

    room.roleSwitch = { mode: "same", w: 5, b: 5 };
    expect(setRoleSwitchEvery(room, "bHand", "b", 4).ok).toBe(true);
    expect(room.roleSwitch).toEqual({ mode: "same", w: 4, b: 4 });
  });
});

describe("Hand & Brain 2v2 state machine", () => {
  it("enforces Brain pick -> Hand move filtering and rejects wrong piece types", () => {
    const room = createHandBrainRoom({ baseSeconds: 300, incrementSeconds: 3 });
    room.seats.wBrain = { playerId: "wb", name: "Alice", rating: 1400, isBot: false };
    room.seats.wHand = { playerId: "wh", name: "Bob", rating: 1420, isBot: false };
    room.seats.bBrain = { playerId: "bb", name: "Cara", rating: 1390, isBot: false };
    room.seats.bHand = { playerId: "bh", name: "Dan", rating: 1410, isBot: false };
    room.status = "LIVE";

    // Hand cannot move before Brain picks
    expect(applyHandMove(room, "wh", "e2", "e4").ok).toBe(false);

    // Brain cannot pick Queen from starting position (no legal Queen moves)
    expect(applyBrainPick(room, "wb", "q").ok).toBe(false);

    // Brain picks Knight ('n') -> g1/b1 highlighted
    expect(applyBrainPick(room, "wb", "n").ok).toBe(true);
    expect(room.phase).toBe("HAND");
    expect(room.highlightedSquares).toEqual(["b1", "g1"]);

    // Hand cannot play a pawn move when Brain picked Knight
    expect(applyHandMove(room, "wh", "e2", "e4").ok).toBe(false);

    // Hand plays Nf3 -> turn switches to Black Brain
    expect(applyHandMove(room, "wh", "g1", "f3").ok).toBe(true);
    expect(room.turn).toBe("b");
    expect(room.phase).toBe("BRAIN");
    expect(room.selectedPieceType).toBeNull();
  });
});
