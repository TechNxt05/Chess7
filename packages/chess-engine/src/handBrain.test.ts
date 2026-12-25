import { describe, expect, it } from "vitest";
import {
  canSetRoleSwitch,
  getAvailableHandBrainPieceTypes,
  getFilteredLegalDestsForPieceType,
  getHighlightedSquaresForPieceType,
  movesUntilRoleSwitch,
} from "./handBrain.js";

describe("Hand & Brain engine helpers", () => {
  it("allows only pawns and knights from the starting position", () => {
    const startFen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    expect(getAvailableHandBrainPieceTypes(startFen)).toEqual(["p", "n"]);
    const knightDests = getFilteredLegalDestsForPieceType(startFen, "n");
    expect(knightDests.get("g1")).toEqual(["f3", "h3"]);
    expect(knightDests.has("e2")).toBe(false);
  });

  it("includes castling under King ('k') and excludes it under Rook ('r')", () => {
    const castleFen = "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1";
    const kingDests = getFilteredLegalDestsForPieceType(castleFen, "k");
    expect(kingDests.get("e1")).toContain("g1");
    expect(kingDests.get("e1")).toContain("c1");

    const rookDests = getFilteredLegalDestsForPieceType(castleFen, "r");
    expect(rookDests.has("e1")).toBe(false);
  });

  it("counts down to a role switch using only that team's moves", () => {
    const rs = { mode: "perTeam", w: 2, b: 3 } as const;
    const moves = (["w", "b", "w", "b"] as const).map((color) => ({ color }));
    expect(movesUntilRoleSwitch(rs, "w", [])).toBe(2);
    expect(movesUntilRoleSwitch(rs, "w", moves)).toBe(2);
    expect(movesUntilRoleSwitch(rs, "b", moves)).toBe(1);
    expect(movesUntilRoleSwitch(null, "w", moves)).toBeNull();
  });

  it("lets a team set its own number, and anyone set a team of bots", () => {
    const person = { isBot: false };
    const seats = { wBrain: person, wHand: null, bBrain: { isBot: true }, bHand: null };
    const rs = { mode: "perTeam", w: 5, b: 5 } as const;
    expect(canSetRoleSwitch(rs, seats, "wBrain", "w")).toBe(true);
    expect(canSetRoleSwitch(rs, seats, "wBrain", "b")).toBe(true);
    expect(canSetRoleSwitch(rs, { ...seats, bHand: person }, "wBrain", "b")).toBe(false);
    expect(canSetRoleSwitch({ ...rs, mode: "same" }, { ...seats, bHand: person }, "wBrain", "b")).toBe(true);
    expect(canSetRoleSwitch(rs, seats, null, "w")).toBe(false);
  });

  it("restricts available piece types during check", () => {
    // Double check: only King can move
    const doubleCheckFen = "4k3/8/8/1B6/8/8/4r3/4K3 w - - 0 1";
    // Rook on e2 checks e1, Bishop on b5 doesn't check e1 — use knight + rook double check:
    const realDoubleCheck = "4k3/8/8/8/8/3n4/4r3/4K3 w - - 0 1";
    expect(getAvailableHandBrainPieceTypes(realDoubleCheck)).toEqual(["k"]);
    expect(getHighlightedSquaresForPieceType(realDoubleCheck, "k")).toEqual(["e1"]);
    expect(doubleCheckFen).toBeTruthy();
  });
});
