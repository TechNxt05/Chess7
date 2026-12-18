import { describe, expect, it } from "vitest";
import type { LabModelAnalysisResult } from "@chess7/shared-types";
import { summarizeComparison } from "./index.js";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

function makeResult(
  modelId: LabModelAnalysisResult["modelId"],
  move: string,
  cp: number | null
): LabModelAnalysisResult {
  return {
    modelId,
    modelName: modelId,
    category: cp !== null ? "SEARCH_ENGINE" : "DECISION_MODEL",
    status: "OK",
    selectedMoveUci: move,
    selectedMoveSan: move,
    candidates: [],
    cp,
    mate: null,
    winPctWhite: null,
    depth: null,
    nodes: null,
    nps: null,
    latencyMs: 50,
    costUsd: 0,
  };
}

describe("Evaluation Comparison Summary", () => {
  it("detects consensus and disagreements across models", () => {
    const summary = summarizeComparison(START_FEN, [
      makeResult("stockfish-wasm", "e2e4", 35),
      makeResult("lichess-cloud", "e2e4", 20),
      makeResult("laya", "g1f3", null),
    ]);
    expect(summary.consensusMoveUci).toBe("e2e4");
    expect(summary.hasDisagreement).toBe(true);
    expect(summary.uniqueMoveCount).toBe(2);
    expect(summary.maxEvalDeltaCp).toBe(15);
  });
});
