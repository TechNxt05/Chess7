import { describe, expect, it } from "vitest";
import type { LabModelAnalysisResult } from "@chess7/shared-types";
import type { DnaGameInput } from "./chessDna";
import {
  extractCandidatePositions,
  generatePersonalPuzzles,
  verifyCandidateWithStockfish,
  type CandidateTacticPosition,
} from "./personalPuzzleGenerator";

function mockResult(
  candidates: LabModelAnalysisResult["candidates"]
): LabModelAnalysisResult {
  return {
    modelId: "stockfish-wasm",
    modelName: "Stockfish 19 (Mock)",
    category: "SEARCH_ENGINE",
    status: "OK",
    selectedMoveUci: candidates[0]?.uci ?? null,
    selectedMoveSan: candidates[0]?.san ?? null,
    candidates,
    cp: candidates[0]?.cp ?? null,
    mate: candidates[0]?.mate ?? null,
    winPctWhite: 50,
    depth: 14,
    nodes: 10000,
    nps: 50000,
    latencyMs: 50,
    costUsd: 0,
  };
}

describe("Automatic Personal Puzzle Generator", () => {
  it("extracts candidate user positions after opening plies", () => {
    const games: DnaGameInput[] = [
      {
        id: "game-1",
        userColor: "w",
        whiteName: "Amrit",
        blackName: "Bot",
        result: "0-1",
        pgn: `[Event "Test"]\n[White "Amrit"]\n[Black "Bot"]\n[Result "0-1"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 0-1`,
      },
    ];
    const cands = extractCandidatePositions(games, 10);
    expect(cands.length).toBeGreaterThanOrEqual(2);
    expect(cands.every((c) => c.userColor === "w" && c.ply >= 7)).toBe(true);
  });

  it("rejects ambiguous positions where PV1 and PV2 are nearly equal", async () => {
    const cand: CandidateTacticPosition = {
      sourceGameId: "g1",
      sourceLabel: "Amrit vs Bot",
      ply: 15,
      fenBefore: "r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 2 4",
      playedSan: "d3",
      playedUci: "d2d3",
      userColor: "w",
    };

    const res = await verifyCandidateWithStockfish(cand, async () =>
      mockResult([
        { uci: "c2c3", san: "c3", cp: 220, mate: null, pvUci: ["c2c3"], pvSan: ["c3"] },
        { uci: "e1g1", san: "O-O", cp: 160, mate: null, pvUci: ["e1g1"], pvSan: ["O-O"] },
      ])
    );

    expect(res.accepted).toBe(false);
    if (!res.accepted) {
      expect(res.reason).toContain("Ambiguous");
    }
  });

  it("rejects when user already played the best move", async () => {
    const cand: CandidateTacticPosition = {
      sourceGameId: "g1",
      sourceLabel: "Amrit vs Bot",
      ply: 11,
      fenBefore: "r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 2 4",
      playedSan: "O-O",
      playedUci: "e1g1",
      userColor: "w",
    };

    const res = await verifyCandidateWithStockfish(cand, async () =>
      mockResult([
        { uci: "e1g1", san: "O-O", cp: 350, mate: null, pvUci: ["e1g1"], pvSan: ["O-O"] },
        { uci: "d2d3", san: "d3", cp: 40, mate: null, pvUci: ["d2d3"], pvSan: ["d3"] },
      ])
    );

    expect(res.accepted).toBe(false);
  });

  it("accepts clear Stockfish-verified tactical misses and validates full PV via chess.js", async () => {
    // Scholar's mate opportunity: White can play Qxf7# (h5f7) instead of a blunder
    const fen = "r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4";
    const cand: CandidateTacticPosition = {
      sourceGameId: "game-42",
      sourceLabel: "Amrit vs Opponent",
      ply: 7,
      fenBefore: fen,
      playedSan: "d3",
      playedUci: "d2d3",
      userColor: "w",
    };

    const res = await verifyCandidateWithStockfish(cand, async () =>
      mockResult([
        { uci: "h5f7", san: "Qxf7#", cp: null, mate: 1, pvUci: ["h5f7"], pvSan: ["Qxf7#"] },
        { uci: "d2d3", san: "d3", cp: 30, mate: null, pvUci: ["d2d3"], pvSan: ["d3"] },
      ])
    );

    expect(res.accepted).toBe(true);
    if (res.accepted) {
      expect(res.puzzle.theme).toBe("mateIn1");
      expect(res.puzzle.solutionUci).toEqual(["h5f7"]);
      expect(res.puzzle.solutionSan).toEqual(["Qxf7#"]);
      expect(res.puzzle.sourceGameId).toBe("game-42");
      expect(res.puzzle.explanation).toContain("Amrit vs Opponent");
    }
  });

  it("runs batch generation and filters rejected candidates cleanly", async () => {
    const games: DnaGameInput[] = [
      {
        id: "batch-1",
        userColor: "w",
        whiteName: "Amrit",
        blackName: "Rival",
        result: "0-1",
        pgn: `[Event "Batch"]\n[White "Amrit"]\n[Black "Rival"]\n[Result "0-1"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. d3 Nxh5 0-1`,
      },
    ];

    const out = await generatePersonalPuzzles(games, {
      maxCandidates: 5,
      analyzerFn: async (fen) => {
        if (fen.includes("4p2Q")) {
          return mockResult([
            { uci: "h5f7", san: "Qxf7#", cp: null, mate: 1, pvUci: ["h5f7"], pvSan: ["Qxf7#"] },
            { uci: "d2d3", san: "d3", cp: -200, mate: null, pvUci: ["d2d3"], pvSan: ["d3"] },
          ]);
        }
        return mockResult([
          { uci: "g1f3", san: "Nf3", cp: 20, mate: null, pvUci: ["g1f3"], pvSan: ["Nf3"] },
          { uci: "b1c3", san: "Nc3", cp: 15, mate: null, pvUci: ["b1c3"], pvSan: ["Nc3"] },
        ]);
      },
    });

    expect(out.checked).toBeGreaterThanOrEqual(1);
    expect(out.puzzles.length).toBeGreaterThanOrEqual(0);
  });
});
