import { describe, expect, it } from "vitest";
import type { Chess7MoveRecord } from "@chess7/chess-engine";
import type { AnalyzedMove, GameAnalysisSummary, MoveClassification } from "./chessAnalysis";
import {
  computeEducationalScore,
  evaluateRetryMove,
  extractKeyMoments,
  type KeyMoment,
} from "./keyMomentsCoach";

function makeMove(ply: number, san: string, uci: string, color: "w" | "b"): Chess7MoveRecord {
  return {
    ply,
    moveNumber: Math.ceil(ply / 2),
    color,
    san,
    uci,
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    fenAfter: "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1",
    whiteTimeMs: 300000,
    blackTimeMs: 300000,
    timeSpentMs: 1000,
    isCheck: san.includes("+") || san.includes("#"),
    isCheckmate: san.includes("#"),
  };
}

function makeAnalyzed(
  ply: number,
  san: string,
  uci: string,
  color: "w" | "b",
  classification: MoveClassification,
  winBeforeWhite: number,
  winAfterWhite: number,
  bestMoveUci: string,
  bestMoveSan: string,
  fenBefore = "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1"
): AnalyzedMove {
  const wb = color === "w" ? winBeforeWhite : 100 - winBeforeWhite;
  const wa = color === "w" ? winAfterWhite : 100 - winAfterWhite;
  return {
    ply,
    moveNumber: Math.ceil(ply / 2),
    color,
    san,
    classification,
    evalBefore: {
      fen: fenBefore,
      cp: 120,
      mate: null,
      bestMoveUci,
      bestMoveSan,
      depth: 13,
      winPctWhite: winBeforeWhite,
      source: "STOCKFISH",
    },
    evalAfter: {
      fen: fenBefore,
      cp: -200,
      mate: null,
      bestMoveUci: null,
      bestMoveSan: null,
      depth: 13,
      winPctWhite: winAfterWhite,
      source: "STOCKFISH",
    },
    winPctDrop: Math.max(0, wb - wa),
    accuracy: 40,
    bestMoveSan,
  };
}

describe("Post-Game Key Moments Coach", () => {
  it("prioritizes competitive turning-point blunders/missed tactics over garbage-time blunders", () => {
    const turningPoint = makeAnalyzed(
      15,
      "h3",
      "h2h3",
      "w",
      "BLUNDER",
      60,
      20,
      "d1d8",
      "Rd8#"
    );
    const garbageTime = makeAnalyzed(
      45,
      "a4",
      "a2a4",
      "w",
      "BLUNDER",
      4,
      1,
      "g1f1",
      "Kf1"
    );

    expect(computeEducationalScore(turningPoint)).toBeGreaterThan(
      computeEducationalScore(garbageTime)
    );
  });

  it("extracts and orders key moments chronologically after ranking by educational relevance", () => {
    const moves: Chess7MoveRecord[] = [
      makeMove(1, "e4", "e2e4", "w"),
      makeMove(2, "e5", "e7e5", "b"),
      makeMove(12, "Qe7", "d8e7", "b"),
      makeMove(21, "Qh5", "d1h5", "w"),
    ];
    const summary: GameAnalysisSummary = {
      whiteAccuracy: 78,
      blackAccuracy: 82,
      countsWhite: {} as Record<MoveClassification, number>,
      countsBlack: {} as Record<MoveClassification, number>,
      analyzedMoves: {
        1: makeAnalyzed(1, "e4", "e2e4", "w", "BOOK", 52, 52, "e2e4", "e4"),
        2: makeAnalyzed(2, "e5", "e7e5", "b", "BOOK", 52, 52, "e7e5", "e5"),
        12: makeAnalyzed(12, "Qe7", "d8e7", "b", "MISSED_WIN", 12, 55, "d8h4", "Qh4+"),
        21: makeAnalyzed(21, "Qh5", "d1h5", "w", "BRILLIANT", 50, 75, "d1h5", "Qh5"),
      },
      evalsByPly: {},
      isAnalyzing: false,
      progress: 100,
    };

    const moments = extractKeyMoments(moves, summary, 5);
    expect(moments.map((m) => m.ply)).toEqual([12, 21]);
    expect(moments[0].category).toBe("MISSED_WIN");
    expect(moments[1].category).toBe("BRILLIANT");
  });

  it("validates retry moves deterministically against FEN and engine best move", () => {
    const moment: KeyMoment = {
      id: "km-1",
      ply: 15,
      moveNumber: 8,
      color: "w",
      playedSan: "Kf1",
      playedUci: "g1f1",
      bestMoveSan: "Rd8#",
      bestMoveUci: "d1d8",
      fenBefore: "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1",
      classification: "MISSED_WIN",
      category: "MISSED_WIN",
      evalBeforeLabel: "M1",
      evalAfterLabel: "0.0",
      winPctDrop: 50,
      educationalScore: 95,
      explanation: "White missed Rd8#.",
    };

    const right = evaluateRetryMove(moment, "d1", "d8");
    expect(right.legal).toBe(true);
    expect(right.correct).toBe(true);

    const sameMistake = evaluateRetryMove(moment, "g1", "f1");
    expect(sameMistake.legal).toBe(true);
    expect(sameMistake.correct).toBe(false);

    const illegal = evaluateRetryMove(moment, "d1", "d9");
    expect(illegal.legal).toBe(false);
    expect(illegal.correct).toBe(false);
  });
});
