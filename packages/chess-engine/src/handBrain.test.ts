import { describe, expect, it } from "vitest";
import {
  getAvailableHandBrainPieceTypes,
  getFilteredLegalDestsForPieceType,
  getHighlightedSquaresForPieceType,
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
