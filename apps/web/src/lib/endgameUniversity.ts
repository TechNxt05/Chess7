import { Chess } from "chess.js";
import type { LabModelAnalysisResult } from "@chess7/shared-types";
import { fetchSyzygyTablebase, type TablebaseResult } from "./chessAnalysis";
import { runBrowserStockfishLab } from "./labClientAnalysis";

export type EndgameCategory = "KING_PAWN" | "ROOK" | "QUEEN" | "THEORETICAL";
export type EndgameDifficulty = "BEGINNER" | "INTERMEDIATE" | "ADVANCED" | "MASTER";
export type EndgameChallengeGoal = "SOLVE_WIN" | "DEFEND_DRAW";

export interface EndgameLesson {
  id: string;
  title: string;
  category: EndgameCategory;
  difficulty: EndgameDifficulty;
  goal: EndgameChallengeGoal;
  fen: string;
  playerColor: "w" | "b";
  keyIdea: string;
  demoLineSan: string[];
}

export interface EndgameOracleResult {
  source: "SYZYGY" | "STOCKFISH" | "STOCKFISH_FALLBACK";
  inSyzygyCoverage: boolean;
  pieceCount: number;
  coverageNote: string;
  categoryLabel: string; // "win" | "draw" | "loss" | "+2.40"
  dtm?: number | null;
  dtz?: number | null;
  bestMoveUci: string | null;
  bestMoveSan: string | null;
  moves: Array<{
    uci: string;
    san: string;
    label: string;
  }>;
}

export interface EndgameLessonProgress {
  completed: boolean;
  attempts: number;
  bestMoveHits: number;
  lastOutcome?: string;
}

export const ENDGAME_CATEGORY_LABELS: Record<EndgameCategory, string> = {
  KING_PAWN: "King & Pawn",
  ROOK: "Rook Endgames",
  QUEEN: "Queen Endgames",
  THEORETICAL: "Theoretical",
};

export const ENDGAME_CURRICULUM: EndgameLesson[] = [
  // KING & PAWN
  {
    id: "kp-opposition",
    title: "Direct Opposition",
    category: "KING_PAWN",
    difficulty: "BEGINNER",
    goal: "SOLVE_WIN",
    fen: "4k3/8/4K3/4P3/8/8/8/8 w - - 0 1",
    playerColor: "w",
    keyIdea: "Advance the King in front of the pawn or seize opposition to escort e5 to e8.",
    demoLineSan: ["Kd6", "Kd8", "e6", "Ke8", "e7"],
  },
  {
    id: "kp-square-rule",
    title: "Rule of the Square",
    category: "KING_PAWN",
    difficulty: "BEGINNER",
    goal: "SOLVE_WIN",
    fen: "8/8/8/4k3/8/8/P7/6K1 w - - 0 1",
    playerColor: "w",
    keyIdea: "Push a4 immediately — Black's King is outside the promotion square!",
    demoLineSan: ["a4", "Kd5", "a5", "Kc6", "a6"],
  },
  {
    id: "kp-distant-opp",
    title: "Distant Opposition Defense",
    category: "KING_PAWN",
    difficulty: "INTERMEDIATE",
    goal: "DEFEND_DRAW",
    fen: "4k3/8/8/8/8/4P3/4K3/8 b - - 0 1",
    playerColor: "b",
    keyIdea: "Maintain an odd number of squares between the Kings on the e-file to hold the draw.",
    demoLineSan: ["Kd7", "Kd3", "Kd6", "Kd4", "Ke6"],
  },
  {
    id: "kp-breakthrough-8pc",
    title: "3-vs-3 Pawn Breakthrough (8+ Pieces)",
    category: "KING_PAWN",
    difficulty: "ADVANCED",
    goal: "SOLVE_WIN",
    fen: "6k1/5ppp/8/5PPP/8/8/8/6K1 w - - 0 1",
    playerColor: "w",
    keyIdea: "Sacrifice with g6! Outside Syzygy 7-piece coverage — verified by Stockfish 19 WASM.",
    demoLineSan: ["g6", "hxg6", "f6", "gxf6", "h6"],
  },

  // ROOK ENDGAMES
  {
    id: "rook-lucena",
    title: "Lucena Position (Building the Bridge)",
    category: "ROOK",
    difficulty: "INTERMEDIATE",
    goal: "SOLVE_WIN",
    fen: "1K1k4/1P6/8/8/8/8/r7/4R3 w - - 0 1",
    playerColor: "w",
    keyIdea: "Play Re4! After Black checks from behind, the White Rook blocks checks on the 4th rank.",
    demoLineSan: ["Re4", "Ra1", "Kc7", "Rc1+", "Kb6"],
  },
  {
    id: "rook-philidor",
    title: "Philidor 3rd-Rank Defense",
    category: "ROOK",
    difficulty: "INTERMEDIATE",
    goal: "DEFEND_DRAW",
    fen: "4k3/8/4P3/4K3/8/8/8/r6R b - - 0 1",
    playerColor: "b",
    keyIdea: "Keep your Rook passive on the 6th rank (Ra6) until the pawn advances, then check from behind.",
    demoLineSan: ["Ra6", "Kf6", "Rb6", "Rh8+", "Kd7"],
  },
  {
    id: "rook-vancura",
    title: "Vancura Side-Check Defense",
    category: "ROOK",
    difficulty: "MASTER",
    goal: "DEFEND_DRAW",
    fen: "8/R7/P2k4/8/8/8/8/1r2K3 b - - 0 1",
    playerColor: "b",
    keyIdea: "Attack the a6 pawn laterally with Rf1+ and Rf6, preventing White's King from hiding.",
    demoLineSan: ["Rf1+", "Ke2", "Rf6"],
  },

  // QUEEN ENDGAMES
  {
    id: "queen-vs-c-pawn",
    title: "Queen vs. 7th-Rank Bishop Pawn",
    category: "QUEEN",
    difficulty: "ADVANCED",
    goal: "DEFEND_DRAW",
    fen: "8/8/8/8/8/1Q6/2p5/k1K5 b - - 0 1",
    playerColor: "b",
    keyIdea: "Use stalemate tricks in the corner (Ka1/Kb1) to save the draw against the Queen.",
    demoLineSan: ["Ka2"],
  },
  {
    id: "queen-vs-rook",
    title: "Queen vs. Rook Technique",
    category: "QUEEN",
    difficulty: "MASTER",
    goal: "SOLVE_WIN",
    fen: "8/8/8/3k4/3r4/8/3K4/4Q3 w - - 0 1",
    playerColor: "w",
    keyIdea: "Drive the defender's King and Rook toward the edge and win the Rook via fork/zugzwang.",
    demoLineSan: ["Kc3", "Rc4+", "Kd3"],
  },

  // THEORETICAL ENDGAMES
  {
    id: "theo-wrong-bishop",
    title: "Wrong-Color Rook Pawn Fortress",
    category: "THEORETICAL",
    difficulty: "BEGINNER",
    goal: "DEFEND_DRAW",
    fen: "7k/8/6K1/7P/8/5B2/8/8 b - - 0 1",
    playerColor: "b",
    keyIdea: "White's Bishop is dark-squared while h8 is light — keep the Black King in the corner!",
    demoLineSan: ["Kg8", "Bd5+", "Kh8"],
  },
  {
    id: "theo-ocb-8pc",
    title: "Opposite-Colored Bishops Fortress (8+ Pieces)",
    category: "THEORETICAL",
    difficulty: "INTERMEDIATE",
    goal: "DEFEND_DRAW",
    fen: "8/5pk1/4p3/4P3/3B1P2/6K1/2b5/8 b - - 0 1",
    playerColor: "b",
    keyIdea: "Blockade on the light squares! Outside Syzygy 7-piece coverage — verified by Stockfish 19.",
    demoLineSan: ["Kg6", "Kg4", "Bf5+"],
  },
  {
    id: "theo-bn-mate",
    title: "Bishop & Knight Checkmate",
    category: "THEORETICAL",
    difficulty: "MASTER",
    goal: "SOLVE_WIN",
    fen: "7k/8/5KN1/8/8/5B2/8/8 w - - 0 1",
    playerColor: "w",
    keyIdea: "Force the defending King into the corner matching your Bishop's square color (h8).",
    demoLineSan: ["Bd5", "Kh7", "Ne5"],
  },
];

export function countPiecesOnBoard(fen: string): number {
  const board = fen.split(" ")[0] ?? "";
  let count = 0;
  for (const ch of board) {
    if ((ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z")) {
      count++;
    }
  }
  return count;
}

export function isWithinSyzygyCoverage(fen: string): boolean {
  return countPiecesOnBoard(fen) <= 7;
}

function uciToSanSafe(fen: string, uci: string | null | undefined): string {
  if (!uci || uci.length < 4) return uci ?? "";
  try {
    const c = new Chess(fen);
    const m = c.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? (uci[4] as "q" | "r" | "b" | "n") : undefined,
    });
    return m?.san ?? uci;
  } catch {
    return uci;
  }
}

export async function queryEndgameOracle(
  fen: string,
  opts?: {
    syzygyFn?: (fen: string) => Promise<TablebaseResult | null>;
    stockfishFn?: (fen: string) => Promise<LabModelAnalysisResult>;
  }
): Promise<EndgameOracleResult> {
  const pieceCount = countPiecesOnBoard(fen);
  const inCoverage = pieceCount <= 7;

  if (inCoverage) {
    const syzygy = await (opts?.syzygyFn ?? fetchSyzygyTablebase)(fen);
    if (syzygy && syzygy.moves.length > 0) {
      const top = syzygy.moves[0]!;
      return {
        source: "SYZYGY",
        inSyzygyCoverage: true,
        pieceCount,
        coverageNote: `Syzygy 7-piece tablebase exact (${pieceCount} pieces).`,
        categoryLabel: syzygy.category,
        dtm: syzygy.dtm ?? null,
        dtz: syzygy.dtz ?? null,
        bestMoveUci: top.uci,
        bestMoveSan: top.san || uciToSanSafe(fen, top.uci),
        moves: syzygy.moves.slice(0, 5).map((m) => ({
          uci: m.uci,
          san: m.san || uciToSanSafe(fen, m.uci),
          label: `${m.category}${typeof m.dtz === "number" ? ` (DTZ ${m.dtz})` : ""}`,
        })),
      };
    }
  }

  const sf = await (
    opts?.stockfishFn ??
    ((targetFen: string) =>
      runBrowserStockfishLab({ fen: targetFen, movetimeMs: 700, multiPv: 3 }))
  )(fen);

  const label =
    sf.mate !== null
      ? `Mate in ${Math.abs(sf.mate)}`
      : sf.cp !== null
        ? `${sf.cp >= 0 ? "+" : ""}${(sf.cp / 100).toFixed(2)}`
        : "0.00";

  return {
    source: inCoverage ? "STOCKFISH_FALLBACK" : "STOCKFISH",
    inSyzygyCoverage: inCoverage,
    pieceCount,
    coverageNote: inCoverage
      ? "Syzygy tablebase unreachable — using Stockfish 19 WASM fallback."
      : `Outside Syzygy 7-piece coverage (${pieceCount} pieces) — using Stockfish 19 WASM.`,
    categoryLabel: label,
    bestMoveUci: sf.selectedMoveUci,
    bestMoveSan: sf.selectedMoveSan ?? uciToSanSafe(fen, sf.selectedMoveUci),
    moves: sf.candidates.slice(0, 4).map((c) => ({
      uci: c.uci,
      san: c.san || uciToSanSafe(fen, c.uci),
      label:
        c.mate != null
          ? `M${c.mate}`
          : c.cp != null
            ? `${c.cp >= 0 ? "+" : ""}${(c.cp / 100).toFixed(2)}`
            : "0.00",
    })),
  };
}
