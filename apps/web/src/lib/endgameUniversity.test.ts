import { describe, expect, it } from "vitest";
import {
  countPiecesOnBoard,
  ENDGAME_CURRICULUM,
  isWithinSyzygyCoverage,
  queryEndgameOracle,
} from "./endgameUniversity";

describe("Chess7 Endgame University", () => {
  it("detects Syzygy 7-piece coverage accurately", () => {
    // 5 pieces (Lucena: K, k, P, r, R) -> in coverage
    expect(countPiecesOnBoard("1K1k4/1P6/8/8/8/8/r7/4R3 w - - 0 1")).toBe(5);
    expect(isWithinSyzygyCoverage("1K1k4/1P6/8/8/8/8/r7/4R3 w - - 0 1")).toBe(true);

    // 8 pieces -> outside Syzygy 7-piece coverage
    expect(countPiecesOnBoard("6k1/5ppp/8/5PPP/8/8/8/6K1 w - - 0 1")).toBe(8);
    expect(isWithinSyzygyCoverage("6k1/5ppp/8/5PPP/8/8/8/6K1 w - - 0 1")).toBe(false);
  });

  it("includes structured lessons across all 4 categories and both Win/Draw goals", () => {
    const categories = new Set(ENDGAME_CURRICULUM.map((l) => l.category));
    const goals = new Set(ENDGAME_CURRICULUM.map((l) => l.goal));
    expect(categories).toEqual(new Set(["KING_PAWN", "ROOK", "QUEEN", "THEORETICAL"]));
    expect(goals).toEqual(new Set(["SOLVE_WIN", "DEFEND_DRAW"]));
  });

  it("routes <=7 piece positions to Syzygy and >7 piece positions to Stockfish with explicit notice", async () => {
    let syzygyCalled = 0;
    let stockfishCalled = 0;

    const r4 = await queryEndgameOracle("1K1k4/1P6/8/8/8/8/r7/4R3 w - - 0 1", {
      syzygyFn: async () => {
        syzygyCalled++;
        return {
          category: "win",
          dtm: 15,
          dtz: 11,
          moves: [{ uci: "e1e4", san: "Re4", category: "win", dtz: 11 }],
        };
      },
      stockfishFn: async () => {
        stockfishCalled++;
        throw new Error("Should not call Stockfish when Syzygy succeeds");
      },
    });
    expect(syzygyCalled).toBe(1);
    expect(stockfishCalled).toBe(0);
    expect(r4.source).toBe("SYZYGY");
    expect(r4.inSyzygyCoverage).toBe(true);
    expect(r4.bestMoveSan).toBe("Re4");

    // 8-piece position: must skip Syzygy and indicate outside coverage
    const r8 = await queryEndgameOracle("6k1/5ppp/8/5PPP/8/8/8/6K1 w - - 0 1", {
      syzygyFn: async () => {
        syzygyCalled++;
        return null;
      },
      stockfishFn: async () => {
        stockfishCalled++;
        return {
          modelId: "stockfish-wasm",
          modelName: "Stockfish 19",
          category: "SEARCH_ENGINE",
          status: "OK",
          selectedMoveUci: "g5g6",
          selectedMoveSan: "g6",
          candidates: [{ uci: "g5g6", san: "g6", cp: 450, mate: null }],
          cp: 450,
          mate: null,
          winPctWhite: 88,
          depth: 14,
          nodes: 5000,
          nps: 20000,
          latencyMs: 50,
          costUsd: 0,
        };
      },
    });
    expect(syzygyCalled).toBe(1); // Syzygy NOT called for 8 pieces!
    expect(stockfishCalled).toBe(1);
    expect(r8.source).toBe("STOCKFISH");
    expect(r8.inSyzygyCoverage).toBe(false);
    expect(r8.coverageNote).toContain("Outside Syzygy 7-piece coverage");
    expect(r8.bestMoveSan).toBe("g6");
  });
});
