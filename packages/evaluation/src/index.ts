import { Chess } from "chess.js";
import type { LabComparisonResult, LabModelAnalysisResult } from "@chess7/shared-types";

export function summarizeComparison(
  fen: string,
  results: LabModelAnalysisResult[]
): LabComparisonResult & { maxEvalDeltaCp: number | null } {
  const chess = new Chess(fen);
  const legalMovesCount = chess.moves().length;

  const okMoves = results
    .filter((r) => r.status === "OK" && r.selectedMoveUci)
    .map((r) => r.selectedMoveUci!);

  const counts = new Map<string, number>();
  for (const uci of okMoves) {
    counts.set(uci, (counts.get(uci) ?? 0) + 1);
  }

  let consensusMoveUci: string | null = null;
  let bestCount = 0;
  for (const [uci, count] of counts.entries()) {
    if (count > bestCount) {
      bestCount = count;
      consensusMoveUci = uci;
    }
  }

  const cps = results
    .filter((r) => r.status === "OK" && typeof r.cp === "number")
    .map((r) => r.cp as number);
  const maxEvalDeltaCp =
    cps.length >= 2 ? Math.max(...cps) - Math.min(...cps) : null;

  return {
    fen,
    legalMovesCount,
    results,
    consensusMoveUci,
    hasDisagreement: counts.size > 1,
    uniqueMoveCount: counts.size,
    maxEvalDeltaCp,
    createdAt: new Date().toISOString(),
  };
}
