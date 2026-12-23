import { analyzeOnDevice, type EngineResult } from "./engine";
import { Chess } from "chess.js";

export type MoveMark = "best" | "good" | "inaccuracy" | "mistake" | "blunder";
export interface ReviewedMove {
  ply: number;
  mark: MoveMark;
  accuracy: number;
  bestSan: string | null;
}
export const MARK_STYLE: Record<MoveMark, { symbol: string; color: string; label: string }> = {
  best: { symbol: "★", color: "#81b64c", label: "Best" },
  good: { symbol: "", color: "#94a3b8", label: "Good" },
  inaccuracy: { symbol: "?!", color: "#f0c15c", label: "Inaccuracy" },
  mistake: { symbol: "?", color: "#e58f2a", label: "Mistake" },
  blunder: { symbol: "??", color: "#ca3431", label: "Blunder" },
};

function winPctWhite(cp: number, mate: number | null): number {
  if (mate !== null) return mate > 0 ? 100 : 0;
  const x = Math.max(-1500, Math.min(1500, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * x)) - 1);
}

/** Same thresholds as the website's Analysis Studio. */
export function reviewMove(
  ply: number,
  color: "w" | "b",
  uci: string,
  before: { win: number; bestUci: string | null; bestSan: string | null },
  winAfter: number
): ReviewedMove {
  const drop = Math.max(0, color === "w" ? before.win - winAfter : winAfter - before.win);
  const isBest = uci === before.bestUci || drop <= 0.5;
  const mark: MoveMark = isBest ? "best" : drop <= 7 ? "good" : drop <= 13 ? "inaccuracy" : drop <= 23 ? "mistake" : "blunder";
  const accuracy = isBest ? 100 : Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * drop) - 3.1669));
  return { ply, mark, accuracy, bestSan: before.bestSan };
}

function finishedWinPct(chess: Chess): number | null {
  if (chess.isCheckmate()) return chess.turn() === "b" ? 100 : 0;
  return chess.isGameOver() ? 50 : null;
}

/** Checks every move of a game. Resolves to null if cancelled or if the engine is unavailable. */
export async function reviewGame(
  steps: Array<{ fen: string; from?: string; to?: string; promotion?: string }>,
  onProgress: (done: number, total: number) => void,
  signal: AbortSignal
): Promise<ReviewedMove[] | null> {
  const evals: Array<{ win: number; bestUci: string | null; bestSan: string | null }> = [];
  for (const [i, step] of steps.entries()) {
    if (signal.aborted) return null;
    const over = finishedWinPct(new Chess(step.fen));
    if (over !== null) evals.push({ win: over, bestUci: null, bestSan: null });
    else {
      const res: EngineResult | null = await analyzeOnDevice(step.fen, { moveTimeMs: 200, signal });
      if (!res || signal.aborted) return null;
      evals.push({ win: winPctWhite(res.cp, res.mate), bestUci: res.bestUci, bestSan: res.bestSan });
    }
    onProgress(i + 1, steps.length);
  }
  return steps.slice(1).map((step, i) => {
    const color = steps[i]!.fen.split(" ")[1] === "b" ? "b" : "w";
    return reviewMove(i + 1, color, `${step.from}${step.to}${step.promotion ?? ""}`, evals[i]!, evals[i + 1]!.win);
  });
}
