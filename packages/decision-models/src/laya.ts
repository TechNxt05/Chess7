import type { LabModelAnalysisResult } from "@chess7/shared-types";
import {
  getLegalMoveOptions,
  normalizePreferenceCandidates,
  validateModelSelectedMove,
} from "./legal.js";

export interface LayaAdapterConfig {
  endpointUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export async function analyzeWithLaya(
  fen: string,
  config: LayaAdapterConfig = {}
): Promise<LabModelAnalysisResult> {
  const started = Date.now();
  const endpoint = config.endpointUrl?.trim();

  if (!endpoint) {
    return {
      modelId: "laya",
      modelName: "Laya (Open-Source System-1)",
      category: "DECISION_MODEL",
      status: "UNAVAILABLE",
      selectedMoveUci: null,
      selectedMoveSan: null,
      candidates: [],
      cp: null,
      mate: null,
      winPctWhite: null,
      depth: null,
      nodes: null,
      nps: null,
      latencyMs: Date.now() - started,
      costUsd: 0,
      error: "Set LAYA_ENDPOINT_URL to enable Laya inference",
    };
  }

  const fetchFn = config.fetchImpl ?? fetch;

  try {
    const { turn, inCheck, moves } = getLegalMoveOptions(fen);
    if (moves.length === 0) {
      return {
        modelId: "laya",
        modelName: "Laya (Open-Source System-1)",
        category: "DECISION_MODEL",
        status: "ERROR",
        selectedMoveUci: null,
        selectedMoveSan: null,
        candidates: [],
        cp: null,
        mate: null,
        winPctWhite: null,
        depth: null,
        nodes: null,
        nps: null,
        latencyMs: Date.now() - started,
        costUsd: 0,
        error: "No legal moves available in position",
      };
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), config.timeoutMs ?? 10000);
    const res = await fetchFn(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fen,
        sideToMove: turn === "w" ? "white" : "black",
        inCheck,
        legalMoves: moves.map((m) => m.uci),
      }),
    });
    clearTimeout(timeout);

    if (!res.ok) {
      return {
        modelId: "laya",
        modelName: "Laya (Open-Source System-1)",
        category: "DECISION_MODEL",
        status: "ERROR",
        selectedMoveUci: null,
        selectedMoveSan: null,
        candidates: [],
        cp: null,
        mate: null,
        winPctWhite: null,
        depth: null,
        nodes: null,
        nps: null,
        latencyMs: Date.now() - started,
        costUsd: 0,
        error: `Laya endpoint HTTP ${res.status}`,
      };
    }

    const data = (await res.json()) as {
      move?: string;
      best_move?: string;
      candidates?: Array<{ move: string; probability?: number; score?: number }>;
    };

    const rawEntries = (data.candidates ?? []).map((c) => ({
      move: c.move,
      probability: c.probability ?? c.score,
    }));
    const candidates = normalizePreferenceCandidates(rawEntries, moves).slice(0, 5);
    const validSelected =
      validateModelSelectedMove(data.move ?? data.best_move, moves) ??
      (candidates[0] ? { uci: candidates[0].uci, san: candidates[0].san } : null);

    if (!validSelected) {
      return {
        modelId: "laya",
        modelName: "Laya (Open-Source System-1)",
        category: "DECISION_MODEL",
        status: "ERROR",
        selectedMoveUci: null,
        selectedMoveSan: null,
        candidates: [],
        cp: null,
        mate: null,
        winPctWhite: null,
        depth: null,
        nodes: null,
        nps: null,
        latencyMs: Date.now() - started,
        costUsd: 0,
        error: "Laya returned an illegal or unrecognized move",
      };
    }

    if (candidates.length === 0) {
      candidates.push({
        uci: validSelected.uci,
        san: validSelected.san,
        preferenceProb: null,
        cp: null,
        mate: null,
        winPctWhite: null,
      });
    }

    return {
      modelId: "laya",
      modelName: "Laya (Open-Source System-1)",
      category: "DECISION_MODEL",
      status: "OK",
      selectedMoveUci: validSelected.uci,
      selectedMoveSan: validSelected.san,
      candidates,
      cp: null,
      mate: null,
      winPctWhite: null,
      depth: null,
      nodes: null,
      nps: null,
      latencyMs: Date.now() - started,
      costUsd: 0,
    };
  } catch (err) {
    return {
      modelId: "laya",
      modelName: "Laya (Open-Source System-1)",
      category: "DECISION_MODEL",
      status: "ERROR",
      selectedMoveUci: null,
      selectedMoveSan: null,
      candidates: [],
      cp: null,
      mate: null,
      winPctWhite: null,
      depth: null,
      nodes: null,
      nps: null,
      latencyMs: Date.now() - started,
      costUsd: 0,
      error: err instanceof Error ? err.message : "Laya request failed",
    };
  }
}
