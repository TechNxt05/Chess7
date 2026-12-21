import { describe, expect, it } from "vitest";
import {
  applyVariantMove,
  createInitialGameState,
  detectChessEndgame,
  generateChess960Fen,
  getLegalDestsMap,
  updateGlicko2,
} from "./index.js";

describe("Chess7 Engine", () => {
  it("plays standard moves, detects Scholar's Mate & openings", () => {
    let g = createInitialGameState({
      id: "g1",
      variant: "standard",
      whiteName: "White",
      blackName: "Black",
    });
    const moves = [
      ["e2", "e4"],
      ["e7", "e5"],
      ["d1", "h5"],
      ["b8", "c6"],
      ["f1", "c4"],
      ["g8", "f6"],
      ["h5", "f7"],
    ] as const;
    for (const [from, to] of moves) {
      const next = applyVariantMove(g, { from, to, elapsedMs: 1000 });
      expect(next).not.toBeNull();
      g = next!;
    }
    expect(g.status).toBe("COMPLETED");
    expect(g.result).toBe("1-0");
    expect(g.checkmatePattern).toBe("Scholar's Mate");
  });

  it("applies increment only to the moving player and skips increment on flag/game-ending moves", () => {
    let g = createInitialGameState({
      id: "clock1",
      variant: "standard",
      whiteName: "W",
      blackName: "B",
      baseSeconds: 60,
      incrementSeconds: 3,
    });
    expect(g.whiteTimeMs).toBe(60000);
    expect(g.blackTimeMs).toBe(60000);

    // White spends 2s -> 60000 - 2000 + 3000 = 61000; Black unchanged
    g = applyVariantMove(g, { from: "e2", to: "e4", elapsedMs: 2000 })!;
    expect(g.whiteTimeMs).toBe(61000);
    expect(g.blackTimeMs).toBe(60000);

    // Black spends 5s -> 60000 - 5000 + 3000 = 58000; White unchanged
    g = applyVariantMove(g, { from: "e7", to: "e5", elapsedMs: 5000 })!;
    expect(g.whiteTimeMs).toBe(61000);
    expect(g.blackTimeMs).toBe(58000);

    // If elapsed >= remaining, clock clamps to 0 without adding increment
    const flagged = applyVariantMove(g, { from: "g1", to: "f3", elapsedMs: 70000 })!;
    expect(flagged.whiteTimeMs).toBe(0);
  });

  it("supports King of the Hill, Chess960, and legal dests", () => {
    const f960 = generateChess960Fen(518);
    expect(f960).toContain("RNBQKBNR");
    const koth = createInitialGameState({
      id: "koth1",
      variant: "kingofthehill",
      whiteName: "A",
      blackName: "B",
    });
    const dests = getLegalDestsMap("kingofthehill", koth.fen);
    expect(dests.get("e2")).toContain("e4");
  });

  it("updates Glicko-2 ratings and detects endgames", () => {
    const updated = updateGlicko2(
      { rating: 1200, rd: 200, volatility: 0.06 },
      { rating: 1400, rd: 150, volatility: 0.06 },
      1
    );
    expect(updated.rating).toBeGreaterThan(1200);
    expect(detectChessEndgame("8/8/4k3/8/8/4R3/4P3/4K3 w - - 0 1")).toBe("Rook & Pawn Endgame");
  });
});
