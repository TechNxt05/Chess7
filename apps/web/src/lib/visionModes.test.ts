import { describe, expect, it } from "vitest";
import {
  computeFogVisibility,
  isLightSquare,
  minKnightMoves,
  sanToSpokenText,
} from "./visionModes";

describe("Blindfold & Fog-of-War Visibility Engine", () => {
  it("hides non-visible opponent pieces completely from maskedFen in Fog-of-War", () => {
    const startFen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    const { visibleSquares, maskedFen } = computeFogVisibility(startFen, "w");

    // White can see its own ranks 1-2 and reach up to rank 4 (pawn pushes + knight jumps)
    expect(visibleSquares.has("e1")).toBe(true);
    expect(visibleSquares.has("e4")).toBe(true);
    // Rank 7 & 8 black pieces are hidden and MUST NOT appear in maskedFen
    expect(visibleSquares.has("e8")).toBe(false);
    expect(visibleSquares.has("e7")).toBe(false);
    const boardPart = maskedFen.split(" ")[0]!;
    expect(boardPart).not.toMatch(/[rnbqkp]/); // zero black pieces leaked!
    expect(boardPart).toContain("RNBQKBNR");
  });

  it("reveals an opponent piece when it is on a reachable capture square", () => {
    // White queen on d1 can see/capture Black pawn on d5 (open d-file)
    const fen = "4k3/8/8/3p4/8/8/8/3QK3 w - - 0 1";
    const { visibleSquares, maskedFen } = computeFogVisibility(fen, "w");
    expect(visibleSquares.has("d5")).toBe(true);
    expect(visibleSquares.has("e8")).toBe(false);
    const boardPart = maskedFen.split(" ")[0]!;
    expect(boardPart).toContain("p"); // d5 pawn visible
    expect(boardPart).not.toContain("k"); // e8 king still hidden
  });

  it("converts SAN moves into clear spoken announcements", () => {
    expect(sanToSpokenText("Nf3", "w")).toBe("White plays Knight f3");
    expect(sanToSpokenText("Bxc6+", "b")).toBe("Black plays Bishop takes c6, check");
    expect(sanToSpokenText("O-O", "w")).toBe("White castles kingside");
    expect(sanToSpokenText("e8=Q#", "w")).toBe("White plays e8, promotes to Queen, checkmate");
  });

  it("computes square colors and minimum knight distances accurately", () => {
    expect(isLightSquare("a1")).toBe(false);
    expect(isLightSquare("h1")).toBe(true);
    expect(isLightSquare("e4")).toBe(true);
    expect(minKnightMoves("b1", "c3")).toBe(1);
    expect(minKnightMoves("a1", "h8")).toBe(6);
  });
});
