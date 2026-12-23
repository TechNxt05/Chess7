"use client";

import { useEffect, useState } from "react";
import { Chess, type Move } from "chess.js";
import { competitorLabel, parseCompetitor } from "@chess7/benchmarking";
import type { LabModelAnalysisResult, LabModelHealth, LabModelId } from "@chess7/shared-types";
import { apiFetch } from "@/lib/api";
import { runBrowserStockfishLab } from "@/lib/labClientAnalysis";

/** Everyone who can play a whole game: the browser engine at several strengths, then server models. */
export const LAB_COMPETITORS = [
  "stockfish-wasm",
  "stockfish-wasm:10",
  "stockfish-wasm:5",
  "stockfish-wasm:0",
  "laya",
  "jev",
  "stockfish-native",
  "lc0",
  "maia",
  "berserk",
];

export type LabAvailability = Record<string, LabModelHealth>;

/** Which models the server can use right now. Null until known, or when the server is unreachable. */
export function useLabAvailability(): LabAvailability | null {
  const [health, setHealth] = useState<LabAvailability | null>(null);
  useEffect(() => {
    let active = true;
    apiFetch<{ health: LabModelHealth[] }>("/api/lab/models/health")
      .then((res) => {
        if (active) setHealth(Object.fromEntries(res.health.map((h) => [h.id, h])));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  return health;
}

export function isAvailable(id: string, health: LabAvailability | null): boolean {
  return health?.[parseCompetitor(id)?.modelId ?? id]?.available ?? true;
}

/** One analysis by any model or browser skill level, reported under the id that was asked for. */
export async function analyzeWithLabModel(
  id: string,
  opts: { fen: string; movetimeMs: number; multiPv: number }
): Promise<LabModelAnalysisResult> {
  const competitor = parseCompetitor(id);
  if (competitor?.modelId === "stockfish-wasm") {
    const res = await runBrowserStockfishLab({ ...opts, skillLevel: competitor.skill });
    return { ...res, modelId: id as LabModelId, modelName: competitorLabel(id) };
  }
  const res = await apiFetch<{ results: LabModelAnalysisResult[] }>("/api/lab/analyze", {
    method: "POST",
    body: JSON.stringify({ ...opts, modelIds: [id] }),
  });
  if (!res.results[0]) throw new Error(`${competitorLabel(id)} gave no answer`);
  return res.results[0];
}

export interface LabBattleResult {
  result: "1-0" | "0-1" | "1/2-1/2";
  reason: string;
  pgn: string;
}

/** The moves of a PGN without its header lines. */
export const pgnMoves = (pgn: string) => pgn.replace(/^\[.*\]\s*/gm, "").trim();

export const MAX_BATTLE_PLIES = 200;

export function battleResult(chess: Chess): LabBattleResult {
  const result = !chess.isCheckmate() ? "1/2-1/2" : chess.turn() === "w" ? "0-1" : "1-0";
  chess.setHeader("Result", result);
  const reason = chess.isCheckmate()
    ? "Checkmate"
    : chess.isStalemate()
      ? "Stalemate"
      : chess.isThreefoldRepetition()
        ? "Repetition"
        : chess.isInsufficientMaterial()
          ? "Insufficient material"
          : chess.isDraw()
            ? "50-move rule"
            : "Move limit";
  return { result, reason, pgn: chess.pgn() };
}

/** Plays one game between two competitors. Returns null when stopped early; throws when a model fails. */
export async function runLabBattle(opts: {
  white: string;
  black: string;
  movetimeMs: number;
  isStopped: () => boolean;
  isPaused?: () => boolean;
  onMove?: (step: { chess: Chess; move: Move; fenBefore: string; analysis: LabModelAnalysisResult; ply: number }) => void;
}): Promise<LabBattleResult | null> {
  const chess = new Chess();
  chess.setHeader("Event", "Chess Lab");
  chess.setHeader("White", competitorLabel(opts.white));
  chess.setHeader("Black", competitorLabel(opts.black));
  for (let ply = 1; ply <= MAX_BATTLE_PLIES && !chess.isGameOver(); ply++) {
    while (opts.isPaused?.() && !opts.isStopped()) await new Promise((r) => setTimeout(r, 200));
    if (opts.isStopped()) return null;
    const id = chess.turn() === "w" ? opts.white : opts.black;
    const fenBefore = chess.fen();
    const analysis = await analyzeWithLabModel(id, { fen: fenBefore, movetimeMs: opts.movetimeMs, multiPv: 1 });
    if (opts.isStopped()) return null;
    const uci = analysis.selectedMoveUci;
    if (analysis.status !== "OK" || !uci) {
      throw new Error(`${competitorLabel(id)}: ${analysis.error || "Model unavailable"}`);
    }
    let move: Move;
    try {
      move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    } catch {
      throw new Error(`${competitorLabel(id)} chose an illegal move (${uci})`);
    }
    opts.onMove?.({ chess, move, fenBefore, analysis, ply });
  }
  return battleResult(chess);
}
