import { describe, expect, it } from "vitest";
import type { LabModelAnalysisResult } from "@chess7/shared-types";
import { runAiDebate, validateLegalMove } from "./aiDebate";

const TEST_FEN = "r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 2 4";

function makeResult(
  partial: Partial<LabModelAnalysisResult> & { modelId: LabModelAnalysisResult["modelId"] }
): LabModelAnalysisResult {
  return {
    modelName: partial.modelId,
    category: "SEARCH_ENGINE",
    status: "OK",
    selectedMoveUci: "e1g1",
    selectedMoveSan: "O-O",
    candidates: [],
    cp: 30,
    mate: null,
    winPctWhite: 52,
    depth: 12,
    nodes: 5000,
    nps: 20000,
    latencyMs: 120,
    costUsd: 0,
    ...partial,
  };
}

describe("AI Debate Arena Multi-Round Orchestrator", () => {
  it("validates legal moves and rejects illegal moves", () => {
    expect(validateLegalMove(TEST_FEN, "e1g1")?.san).toBe("O-O");
    expect(validateLegalMove(TEST_FEN, "e1e8")).toBeNull();
  });

  it("separates blind Round 1 from Round 2 re-evaluation, skips unavailable models, and keeps metric domains separate", async () => {
    const record = await runAiDebate({
      fen: TEST_FEN,
      modelIds: ["stockfish-wasm", "laya", "maia", "berserk"],
      analyzeModelsFn: async () => [
        makeResult({
          modelId: "stockfish-wasm",
          modelName: "Stockfish 19",
          category: "SEARCH_ENGINE",
          selectedMoveUci: "c2c3",
          selectedMoveSan: "c3",
          cp: 45,
          candidates: [{ uci: "c2c3", san: "c3", cp: 45, mate: null, pvUci: ["c2c3"], pvSan: ["c3"] }],
        }),
        makeResult({
          modelId: "laya",
          modelName: "Laya",
          category: "DECISION_MODEL",
          selectedMoveUci: "b1c3",
          selectedMoveSan: "Nc3",
          cp: null,
          depth: null,
          candidates: [{ uci: "b1c3", san: "Nc3", preferenceProb: 0.62 }],
        }),
        makeResult({
          modelId: "maia",
          modelName: "Maia",
          category: "NEURAL_ENGINE",
          selectedMoveUci: "d2d3",
          selectedMoveSan: "d3",
          cp: null,
          depth: null,
          candidates: [{ uci: "d2d3", san: "d3", preferenceProb: 0.44 }],
        }),
        makeResult({
          modelId: "berserk",
          modelName: "Berserk",
          status: "UNAVAILABLE",
          selectedMoveUci: null,
          error: "Worker offline",
        }),
      ],
      verifyEngineFn: async () =>
        makeResult({
          modelId: "stockfish-wasm",
          modelName: "Stockfish 19 (Verifier)",
          selectedMoveUci: "c2c3",
          selectedMoveSan: "c3",
          cp: 120,
          candidates: [
            { uci: "c2c3", san: "c3", cp: 120, mate: null, pvUci: ["c2c3"], pvSan: ["c3"] },
            { uci: "b1c3", san: "Nc3", cp: 20, mate: null, pvUci: ["b1c3"], pvSan: ["Nc3"] },
            { uci: "d2d3", san: "d3", cp: 10, mate: null, pvUci: ["d2d3"], pvSan: ["d3"] },
          ],
        }),
    });

    expect(record.skippedModels).toHaveLength(1);
    expect(record.skippedModels[0]?.modelId).toBe("berserk");
    expect(record.participants).toHaveLength(3);
    expect(record.disagreementCount).toBe(3);

    const laya = record.participants.find((p) => p.modelId === "laya")!;
    expect(laya.round1MoveSan).toBe("Nc3");
    expect(laya.round2MoveSan).toBe("c3");
    expect(laya.changedMind).toBe(true);
    expect(laya.engineEval).toBeNull();
    expect(laya.decisionConfidence?.preferenceScore).toBe(0.62);

    const maia = record.participants.find((p) => p.modelId === "maia")!;
    expect(maia.humanPrediction?.predictedSan).toBe("d3");
    expect(maia.changedMind).toBe(false); // preserves human prediction

    expect(record.finalSummary.bestMoveSan).toBe("c3");
  });
});
