import { describe, expect, it } from "vitest";
import type { LabModelAnalysisResult } from "@chess7/shared-types";
import { evaluateHybridDecision } from "./hybrid.js";
import { askCoachWithFallback, callGroundedChessCoach } from "./llm.js";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

describe("AI Orchestrator & Grounded Coach", () => {
  it("triggers blunder shield when primary move exceeds threshold", () => {
    const primary: LabModelAnalysisResult = {
      modelId: "laya",
      modelName: "Laya",
      category: "DECISION_MODEL",
      status: "OK",
      selectedMoveUci: "g2g4",
      selectedMoveSan: "g4",
      candidates: [],
      cp: null,
      mate: null,
      winPctWhite: null,
      depth: null,
      nodes: null,
      nps: null,
      latencyMs: 30,
      costUsd: 0,
    };
    const verifier: LabModelAnalysisResult = {
      modelId: "stockfish-wasm",
      modelName: "Stockfish",
      category: "SEARCH_ENGINE",
      status: "OK",
      selectedMoveUci: "e2e4",
      selectedMoveSan: "e4",
      candidates: [
        { uci: "e2e4", san: "e4", cp: 35 },
        { uci: "g2g4", san: "g4", cp: -180 },
      ],
      cp: 35,
      mate: null,
      winPctWhite: 54,
      depth: 14,
      nodes: 10000,
      nps: 500000,
      latencyMs: 200,
      costUsd: 0,
    };

    const out = evaluateHybridDecision(
      {
        id: "laya-shield",
        name: "Laya + Stockfish Shield",
        description: "Test",
        primaryModel: "laya",
        verifierModel: "stockfish-wasm",
        blunderThresholdCp: 80,
      },
      primary,
      verifier
    );

    expect(out.selectedMoveUci).toBe("e2e4");
    expect(out.vetoedMoveUci).toBe("g2g4");
    expect(out.evalDeltaCp).toBe(215);
  });

  it("degrades gracefully when LLM API keys are missing", async () => {
    const res = await callGroundedChessCoach(
      { fen: START_FEN, provider: "gemini", question: "Explain e4" },
      {}
    );
    expect(res.ok).toBe(false);
    expect(res.error).toContain("GEMINI_API_KEY");
  });

  it("compares forced mates with ordinary scores", () => {
    const base = {
      modelName: "x",
      category: "SEARCH_ENGINE" as const,
      status: "OK" as const,
      winPctWhite: null,
      depth: 10,
      nodes: null,
      nps: null,
      latencyMs: 1,
      costUsd: 0,
    };
    const decide = (primaryLine: { cp: number | null; mate: number | null }) =>
      evaluateHybridDecision(
        { id: "p", name: "p", description: "", primaryModel: "laya", verifierModel: "stockfish-wasm", blunderThresholdCp: 80 },
        { ...base, modelId: "laya", selectedMoveUci: "g1f3", selectedMoveSan: "Nf3", candidates: [], cp: null, mate: null },
        {
          ...base,
          modelId: "stockfish-wasm",
          selectedMoveUci: "e2e4",
          selectedMoveSan: "e4",
          cp: null,
          mate: 2,
          candidates: [
            { uci: "e2e4", san: "e4", cp: null, mate: 2 },
            { uci: "g1f3", san: "Nf3", ...primaryLine },
          ],
        }
      );
    expect(decide({ cp: null, mate: 3 }).selectedMoveUci).toBe("g1f3");
    expect(decide({ cp: 300, mate: null }).vetoedMoveUci).toBe("g1f3");
  });

  it("asks another configured provider when the chosen one fails", async () => {
    const fake = (async (url: string) =>
      String(url).includes("groq")
        ? new Response(JSON.stringify({ choices: [{ message: { content: "Control the centre." } }] }))
        : new Response("", { status: 503 })) as unknown as typeof fetch;
    const ask = (keys: Parameters<typeof askCoachWithFallback>[1]) =>
      askCoachWithFallback({ fen: START_FEN, provider: "gemini", question: "Plan?" }, keys, fake);
    expect(await ask({ geminiKey: "a", groqKey: "b" })).toMatchObject({ ok: true, provider: "groq" });
    expect(await ask({ geminiKey: "a" })).toMatchObject({ ok: false, provider: "gemini" });
  });
});
