import { Chess } from "chess.js";

export type PuzzleDifficulty = "BEGINNER" | "INTERMEDIATE" | "ADVANCED" | "MASTER";
export type PuzzleRushMode = "RUSH_3M" | "RUSH_5M" | "SURVIVAL" | "SPEEDRUN";

export const PUZZLE_THEME_CATALOG: Array<{ id: string; label: string }> = [
  { id: "mateIn1", label: "Mate in 1" },
  { id: "mateIn2", label: "Mate in 2" },
  { id: "mateIn3", label: "Mate in 3" },
  { id: "fork", label: "Fork" },
  { id: "pin", label: "Pin" },
  { id: "skewer", label: "Skewer" },
  { id: "discoveredAttack", label: "Discovered Attack" },
  { id: "deflection", label: "Deflection" },
  { id: "sacrifice", label: "Sacrifice" },
  { id: "endgame", label: "Endgame" },
  { id: "backRankMate", label: "Back-Rank Mate" },
  { id: "smotheredMate", label: "Smothered Mate" },
];

export function classifyDifficulty(rating: number): PuzzleDifficulty {
  if (rating < 1050) return "BEGINNER";
  if (rating < 1500) return "INTERMEDIATE";
  if (rating < 1900) return "ADVANCED";
  return "MASTER";
}

export function validatePuzzleDefinition(
  fen: string,
  solutionUci: string[]
): { valid: boolean; reason?: string; finalFen?: string; isCheckmate?: boolean } {
  if (!Array.isArray(solutionUci) || solutionUci.length === 0) {
    return { valid: false, reason: "Empty solutionUci" };
  }
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch (err) {
    return { valid: false, reason: `Invalid FEN: ${err instanceof Error ? err.message : String(err)}` };
  }

  for (let i = 0; i < solutionUci.length; i++) {
    const uci = solutionUci[i];
    if (!uci || uci.length < 4) {
      return { valid: false, reason: `Invalid UCI at step ${i}: ${uci}` };
    }
    try {
      const mv = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? (uci[4] as "q" | "r" | "b" | "n") : undefined,
      });
      if (!mv) return { valid: false, reason: `Illegal move at step ${i}: ${uci}` };
    } catch {
      return { valid: false, reason: `Illegal move at step ${i}: ${uci}` };
    }
  }

  return {
    valid: true,
    finalFen: chess.fen(),
    isCheckmate: chess.isCheckmate(),
  };
}

export function computePuzzleRatingUpdate(
  playerRating: number,
  puzzleRating: number,
  solved: boolean
): { newRating: number; delta: number } {
  const expected = 1 / (1 + Math.pow(10, (puzzleRating - playerRating) / 400));
  const actual = solved ? 1 : 0;
  const kFactor = 28;
  const rawDelta = Math.round(kFactor * (actual - expected));
  // Guarantee at least +5 on solve and -5 on miss so feedback feels responsive
  const delta = solved ? Math.max(5, rawDelta) : Math.min(-5, rawDelta);
  const newRating = Math.max(400, Math.min(3200, playerRating + delta));
  return { newRating, delta: newRating - playerRating };
}

export function getRushDurationLimitMs(mode: PuzzleRushMode): number | null {
  if (mode === "RUSH_3M") return 3 * 60 * 1000;
  if (mode === "RUSH_5M") return 5 * 60 * 1000;
  return null;
}

export function evaluateRushTimer(
  mode: PuzzleRushMode,
  elapsedMs: number,
  strikes: number
): { expired: boolean; remainingMs: number; reason?: "TIME_UP" | "STRIKES" } {
  if (mode === "SURVIVAL" && strikes >= 3) {
    return { expired: true, remainingMs: 0, reason: "STRIKES" };
  }
  const limit = getRushDurationLimitMs(mode);
  if (limit !== null) {
    const remainingMs = Math.max(0, limit - elapsedMs);
    if (remainingMs <= 0) {
      return { expired: true, remainingMs: 0, reason: "TIME_UP" };
    }
    if (mode === "RUSH_3M" || mode === "RUSH_5M") {
      if (strikes >= 3) {
        return { expired: true, remainingMs, reason: "STRIKES" };
      }
    }
    return { expired: false, remainingMs };
  }
  // SPEEDRUN has no time cap and unlimited strikes
  return { expired: false, remainingMs: 0 };
}

export interface LeaderboardCandidate {
  playerName: string;
  mode: PuzzleRushMode;
  score: number;
  bestStreak: number;
  durationMs: number;
}

export function rankLeaderboardEntries<T extends LeaderboardCandidate>(entries: T[]): T[] {
  return [...entries].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.bestStreak !== a.bestStreak) return b.bestStreak - a.bestStreak;
    return a.durationMs - b.durationMs;
  });
}
