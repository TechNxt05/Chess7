import { describe, expect, it } from "vitest";
import {
  applyCustomMove,
  canUseStockfish8x8,
  createEmptyCustomBoard,
  generateLegalCustomMoves,
  HYPOTHETICAL_PRESETS,
  isInCheck,
} from "./customBoardEngine";

describe("Hypothetical Studio Fairy Pieces (Amazon, Archbishop, Chancellor)", () => {
  it("Amazon combines Queen sliding rays and Knight leaps, leaping over blockers", () => {
    const s = createEmptyCustomBoard(8);
    s.grid[4][4] = { color: "w", type: "a" }; // e4
    // Surround orthogonally & diagonally with own pawns on d3,d4,d5,e3,e5,f3,f4,f5
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        s.grid[4 + dr]![4 + dc] = { color: "w", type: "p" };
      }
    }
    const moves = generateLegalCustomMoves(s).filter((m) => m.fromR === 4 && m.fromC === 4);
    // All 8 sliding rays are blocked by own pawns, but all 8 Knight jumps remain legal!
    expect(moves).toHaveLength(8);
  });

  it("Archbishop moves diagonally + knight jumps, and never orthogonally", () => {
    const s = createEmptyCustomBoard(8);
    s.grid[4][4] = { color: "w", type: "h" }; // e4
    const moves = generateLegalCustomMoves(s);
    const targets = new Set(moves.map((m) => `${m.toR},${m.toC}`));

    // Diagonal + Knight jumps should be present
    expect(targets.has("0,0")).toBe(true); // a8 diag
    expect(targets.has("2,5")).toBe(true); // knight jump
    // Orthogonal square e5 (3,4) must NOT be reachable
    expect(targets.has("3,4")).toBe(false);
  });

  it("Chancellor moves orthogonally + knight jumps, and never diagonally", () => {
    const s = createEmptyCustomBoard(8);
    s.grid[4][4] = { color: "w", type: "c" }; // e4
    const moves = generateLegalCustomMoves(s);
    const targets = new Set(moves.map((m) => `${m.toR},${m.toC}`));

    // Orthogonal + Knight jumps should be present
    expect(targets.has("0,4")).toBe(true); // e8 ortho
    expect(targets.has("2,5")).toBe(true); // knight jump
    // Diagonal square f5 (3,5) must NOT be reachable
    expect(targets.has("3,5")).toBe(false);
  });

  it("detects check from fairy pieces and disables standard Stockfish 8x8 when fairy pieces exist", () => {
    const s = createEmptyCustomBoard(8);
    s.grid[0][4] = { color: "b", type: "k" };
    s.grid[7][4] = { color: "w", type: "k" };
    s.grid[2][5] = { color: "w", type: "h" }; // Archbishop knight-checking Black king at (0,4)!

    expect(canUseStockfish8x8(s)).toBe(false);
    expect(isInCheck(s, "b")).toBe(true);
    expect(isInCheck(s, "w")).toBe(false);
  });

  it("supports configurable pawn promotion to Amazon/Chancellor/Archbishop", () => {
    const s = createEmptyCustomBoard(8);
    s.promotionPiece = "a";
    s.grid[1][0] = { color: "w", type: "p" };
    const moves = generateLegalCustomMoves(s);
    expect(moves[0]?.promotion).toBe("a");

    const after = applyCustomMove(s, moves[0]!);
    expect(after.grid[0][0]).toEqual({ color: "w", type: "a" });
  });

  it("builds valid 10x10 and 8x8 Fairy Clash presets", () => {
    const grand = HYPOTHETICAL_PRESETS.find((p) => p.id === "10x10-fairy-grand")!;
    const clash = HYPOTHETICAL_PRESETS.find((p) => p.id === "8x8-fairy-clash")!;
    expect(grand).toBeDefined();
    expect(clash).toBeDefined();

    const s10 = grand.build();
    expect(s10.size).toBe(10);
    expect(generateLegalCustomMoves(s10).length).toBeGreaterThan(20);

    const s8 = clash.build();
    expect(s8.size).toBe(8);
    expect(canUseStockfish8x8(s8)).toBe(false);
    expect(generateLegalCustomMoves(s8).length).toBeGreaterThan(15);
  });

  it("keeps armies that Stockfish cannot load on the built-in engine", () => {
    const usable = (id: string) => canUseStockfish8x8(HYPOTHETICAL_PRESETS.find((x) => x.id === id)!.build());
    expect(usable("4q-vs-20p")).toBe(false);
    expect(HYPOTHETICAL_PRESETS.filter((x) => usable(x.id)).length).toBeGreaterThan(0);
  });
});
