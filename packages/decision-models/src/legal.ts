import { Chess } from "chess.js";
import type { LabCandidateMove } from "@chess7/shared-types";

export interface LegalMoveOption {
  uci: string;
  san: string;
}

export function getLegalMoveOptions(fen: string): {
  turn: "w" | "b";
  inCheck: boolean;
  moves: LegalMoveOption[];
} {
  const chess = new Chess(fen);
  const verbose = chess.moves({ verbose: true });
  return {
    turn: chess.turn(),
    inCheck: chess.inCheck(),
    moves: verbose.map((m) => ({
      uci: `${m.from}${m.to}${m.promotion ?? ""}`,
      san: m.san,
    })),
  };
}

export function validateModelSelectedMove(
  selectedRaw: string | null | undefined,
  legalMoves: LegalMoveOption[]
): LegalMoveOption | null {
  if (!selectedRaw) return null;
  const trimmed = selectedRaw.trim();
  const byUci = legalMoves.find((m) => m.uci.toLowerCase() === trimmed.toLowerCase());
  if (byUci) return byUci;
  const bySan = legalMoves.find((m) => m.san === trimmed);
  return bySan ?? null;
}

export function normalizePreferenceCandidates(
  entries: Array<{ move: string; probability?: number }>,
  legalMoves: LegalMoveOption[]
): LabCandidateMove[] {
  const result: LabCandidateMove[] = [];
  const seen = new Set<string>();

  for (const entry of entries) {
    const valid = validateModelSelectedMove(entry.move, legalMoves);
    if (!valid || seen.has(valid.uci)) continue;
    seen.add(valid.uci);
    result.push({
      uci: valid.uci,
      san: valid.san,
      preferenceProb:
        typeof entry.probability === "number" && Number.isFinite(entry.probability)
          ? Math.max(0, Math.min(1, entry.probability))
          : null,
      cp: null,
      mate: null,
      winPctWhite: null,
    });
  }

  return result.sort((a, b) => (b.preferenceProb ?? 0) - (a.preferenceProb ?? 0));
}
