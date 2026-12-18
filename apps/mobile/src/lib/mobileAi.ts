import { Chess } from "chess.js";

const PIECE_VALUES: Record<string, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 0,
};

function evaluateMaterial(chess: Chess): number {
  if (chess.isCheckmate()) {
    return chess.turn() === "w" ? -100000 : 100000;
  }
  if (chess.isDraw()) return 0;

  let score = 0;
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p) continue;
      const val = PIECE_VALUES[p.type] ?? 0;
      const centerBonus = r >= 2 && r <= 5 && c >= 2 && c <= 5 ? 12 : 0;
      score += p.color === "w" ? val + centerBonus : -(val + centerBonus);
    }
  }
  return score;
}

export function pickOfflineBotMove(fen: string): { from: string; to: string; promotion?: "q" } | null {
  const chess = new Chess(fen);
  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) return null;

  const isWhite = chess.turn() === "w";
  let bestScore = isWhite ? -Infinity : Infinity;
  let bestMove = moves[0];

  for (const m of moves) {
    chess.move(m);
    let score = evaluateMaterial(chess);
    // 1-ply opponent capture reply check
    const replies = chess.moves({ verbose: true });
    if (replies.length > 0) {
      let worstReply = isWhite ? Infinity : -Infinity;
      for (const rep of replies.slice(0, 18)) {
        chess.move(rep);
        const s = evaluateMaterial(chess);
        if (isWhite ? s < worstReply : s > worstReply) worstReply = s;
        chess.undo();
      }
      score = worstReply;
    }
    chess.undo();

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
