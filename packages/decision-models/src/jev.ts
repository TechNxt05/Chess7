import type { LabModelAnalysisResult } from "@chess7/shared-types";
import {
  getLegalMoveOptions,
  normalizePreferenceCandidates,
  validateModelSelectedMove,
} from "./legal.js";

export interface JevAdapterConfig {
  apiKey?: string;
  apiUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export async function analyzeWithJev(
  fen: string,
  config: JevAdapterConfig = {}
): Promise<LabModelAnalysisResult> {
  const started = Date.now();
  const apiKey = config.apiKey?.trim();

  if (!apiKey) {
    return {
      modelId: "jev",
      modelName: "Jev (TypeSafe AI System-1)",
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
      costUsd: null,
      error: "Deactivated: JEV_API_KEY not configured (paid API)",
    };
  }

  const endpoint = (config.apiUrl?.trim() || "https://api.typesafe.ai/v1/decisions").replace(/\/$/, "");
  const fetchFn = config.fetchImpl ?? fetch;

  try {
    const { turn, inCheck, moves } = getLegalMoveOptions(fen);
    if (moves.length === 0) {
      return {
        modelId: "jev",
        modelName: "Jev (TypeSafe AI System-1)",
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
        costUsd: null,
        error: "No legal moves available in position",
      };
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), config.timeoutMs ?? 8000);
    const res = await fetchFn(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        type: "choice",
        context: {
          fen,
          sideToMove: turn === "w" ? "white" : "black",
          inCheck,
        },
        choices: moves.map((m) => m.uci),
      }),
    });
    clearTimeout(timeout);

    if (!res.ok) {
      return {
        modelId: "jev",
        modelName: "Jev (TypeSafe AI System-1)",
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
        costUsd: null,
        error: `Jev API HTTP ${res.status}`,
      };
    }

    const data = (await res.json()) as {
      choice?: string;
      selected?: string;
      probabilities?: Record<string, number>;
      scores?: Array<{ choice: string; probability?: number }>;
      usage?: { input_tokens?: number; cost_usd?: number };
    };

    const rawEntries: Array<{ move: string; probability?: number }> = [];
    if (Array.isArray(data.scores)) {
      for (const s of data.scores) rawEntries.push({ move: s.choice, probability: s.probability });
    } else if (data.probabilities && typeof data.probabilities === "object") {
      for (const [move, probability] of Object.entries(data.probabilities)) {
        rawEntries.push({ move, probability });
      }
    }

    const candidates = normalizePreferenceCandidates(rawEntries, moves).slice(0, 5);
    const validSelected =
      validateModelSelectedMove(data.choice ?? data.selected, moves) ??
      (candidates[0] ? { uci: candidates[0].uci, san: candidates[0].san } : null);

    if (!validSelected) {
      return {
        modelId: "jev",
        modelName: "Jev (TypeSafe AI System-1)",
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
        costUsd: data.usage?.cost_usd ?? null,
        error: "Jev returned an illegal or unrecognized move",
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

    const inputTokens = data.usage?.input_tokens ?? 0;
    const costUsd =
      typeof data.usage?.cost_usd === "number"
        ? data.usage.cost_usd
        : inputTokens > 0
          ? (inputTokens / 1_000_000) * 0.042
          : null;

    return {
      modelId: "jev",
      modelName: "Jev (TypeSafe AI System-1)",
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
      costUsd,
      rawMeta: { inputTokens },
    };
  } catch (err) {
    return {
      modelId: "jev",
      modelName: "Jev (TypeSafe AI System-1)",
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
      costUsd: null,
      error: err instanceof Error ? err.message : "Jev request failed",
    };
  }
}
