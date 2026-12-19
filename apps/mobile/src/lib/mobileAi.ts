import { Chess } from "chess.js";

export type MobileBotLevel = "BEGINNER" | "INTERMEDIATE" | "CLUB" | "MASTER";

export const MOBILE_BOT_PROFILES: Record<
  MobileBotLevel,
  { label: string; elo: number; depth: number; randomness: number }
> = {
  BEGINNER: { label: "Pappu Pawn", elo: 600, depth: 1, randomness: 140 },
  INTERMEDIATE: { label: "Vikram Club", elo: 1200, depth: 2, randomness: 45 },
  CLUB: { label: "Captain Cool", elo: 1550, depth: 2, randomness: 12 },
  MASTER: { label: "Anand Tactician", elo: 2000, depth: 3, randomness: 0 },
};

const PIECE_VALUES: Record<string, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 0,
};

function evaluatePosition(chess: Chess): number {
  if (chess.isCheckmate()) {
    return chess.turn() === "w" ? -100000 : 100000;
  }
  if (chess.isDraw()) return 0;

  let score = 0;
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r]?.[c];
      if (!p) continue;
      const val = PIECE_VALUES[p.type] ?? 0;
      const centerBonus = r >= 2 && r <= 5 && c >= 2 && c <= 5 ? 14 : 0;
      const advanceBonus =
        p.type === "p" ? (p.color === "w" ? (6 - r) * 6 : (r - 1) * 6) : 0;
      const total = val + centerBonus + advanceBonus;
      score += p.color === "w" ? total : -total;
    }
  }
  if (chess.inCheck()) {
    score += chess.turn() === "w" ? -35 : 35;
  }
  return score;
}

function alphaBeta(
  chess: Chess,
  depth: number,
  alpha: number,
  beta: number,
  maximizing: boolean
): number {
  if (depth === 0 || chess.isGameOver()) {
    return evaluatePosition(chess);
  }
  const moves = chess.moves({ verbose: true });
  // Order captures and checks first for better pruning
  moves.sort((a, b) => {
    const sa = (a.captured ? 10 : 0) + (a.san.includes("+") ? 5 : 0);
    const sb = (b.captured ? 10 : 0) + (b.san.includes("+") ? 5 : 0);
    return sb - sa;
  });

  if (maximizing) {
    let value = -Infinity;
    for (const m of moves.slice(0, depth >= 2 ? 22 : 30)) {
      chess.move(m);
      value = Math.max(value, alphaBeta(chess, depth - 1, alpha, beta, false));
      chess.undo();
      alpha = Math.max(alpha, value);
      if (alpha >= beta) break;
    }
    return value;
  } else {
    let value = Infinity;
    for (const m of moves.slice(0, depth >= 2 ? 22 : 30)) {
      chess.move(m);
      value = Math.min(value, alphaBeta(chess, depth - 1, alpha, beta, true));
      chess.undo();
      beta = Math.min(beta, value);
      if (alpha >= beta) break;
    }
    return value;
  }
}

export function pickOfflineBotMove(
  fen: string,
  level: MobileBotLevel = "CLUB"
): { from: string; to: string; promotion?: "q" } | null {
  const profile = MOBILE_BOT_PROFILES[level];
  const chess = new Chess(fen);
  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) return null;

  const isWhite = chess.turn() === "w";
  let bestScore = isWhite ? -Infinity : Infinity;
  let bestMove = moves[0]!;

  for (const m of moves) {
    chess.move(m);
    const raw = alphaBeta(chess, Math.max(0, profile.depth - 1), -Infinity, Infinity, !isWhite);
    chess.undo();

    const jitter = profile.randomness > 0 ? (Math.random() - 0.5) * profile.randomness : 0;
    const score = raw + jitter;

    if (isWhite ? score > bestScore : score < bestScore) {
      bestScore = score;
      bestMove = m;
    }
  }

  return {
    from: bestMove.from,
    to: bestMove.to,
    promotion: bestMove.promotion ? "q" : undefined,
  };
}

export async function fetchLichessCloudMobile(fen: string): Promise<{
  evalLabel: string;
  bestMove: string | null;
} | null> {
  try {
    const res = await fetch(
      `https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}&multiPv=1`
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      pvs?: Array<{ cp?: number; mate?: number; moves?: string }>;
    };
    const top = data.pvs?.[0];
    if (!top) return null;
    const evalLabel =
      typeof top.mate === "number"
        ? `M${top.mate}`
        : typeof top.cp === "number"
          ? `${top.cp >= 0 ? "+" : ""}${(top.cp / 100).toFixed(2)}`
          : "0.00";
    const bestMove = top.moves?.split(" ")[0] ?? null;
    return { evalLabel, bestMove };
  } catch {
    return null;
  }
}
