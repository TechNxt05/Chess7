import { Chess } from "chess.js";
import type { Chess7MoveRecord } from "./types.js";

export interface OpeningEntry {
  prefix: string;
  eco: string;
  name: string;
}

export const OPENING_BOOK: OpeningEntry[] = [
  { prefix: "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6", eco: "B90", name: "Sicilian Defense: Najdorf" },
  { prefix: "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6", eco: "B70", name: "Sicilian Defense: Dragon" },
  { prefix: "e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6", eco: "B34", name: "Sicilian Defense: Accelerated Dragon" },
  { prefix: "e4 c5 Nf3 Nc6 d4 cxd4 Nxd4", eco: "B32", name: "Sicilian Defense: Open" },
  { prefix: "e4 c5 c3", eco: "B22", name: "Sicilian Defense: Alapin Variation" },
  { prefix: "e4 c5 Nc3", eco: "B23", name: "Sicilian Defense: Closed" },
  { prefix: "e4 c5", eco: "B20", name: "Sicilian Defense" },
  { prefix: "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6", eco: "C78", name: "Ruy Lopez: Morphy Defense" },
  { prefix: "e4 e5 Nf3 Nc6 Bb5 Nf6", eco: "C65", name: "Ruy Lopez: Berlin Defense" },
  { prefix: "e4 e5 Nf3 Nc6 Bb5 a6", eco: "C70", name: "Ruy Lopez: Morphy Defense" },
  { prefix: "e4 e5 Nf3 Nc6 Bb5", eco: "C60", name: "Ruy Lopez" },
  { prefix: "e4 e5 Nf3 Nc6 Bc4 Bc5 b4", eco: "C51", name: "Italian Game: Evans Gambit" },
  { prefix: "e4 e5 Nf3 Nc6 Bc4 Bc5", eco: "C50", name: "Italian Game: Giuoco Piano" },
  { prefix: "e4 e5 Nf3 Nc6 Bc4 Nf6", eco: "C55", name: "Italian Game: Two Knights Defense" },
  { prefix: "e4 e5 Nf3 Nc6 Bc4", eco: "C50", name: "Italian Game" },
  { prefix: "e4 e5 Nf3 Nc6 Nc3 Nf6", eco: "C47", name: "Four Knights Game" },
  { prefix: "e4 e5 Nf3 Nc6 d4", eco: "C44", name: "Scotch Game" },
  { prefix: "e4 e5 Nf3 Nf6", eco: "C42", name: "Petrov's Defense" },
  { prefix: "e4 e5 Nf3 d6", eco: "C41", name: "Philidor Defense" },
  { prefix: "e4 e5 f4", eco: "C30", name: "King's Gambit" },
  { prefix: "e4 e5 Nc3", eco: "C25", name: "Vienna Game" },
  { prefix: "e4 e5 Bc4", eco: "C23", name: "Bishop's Opening" },
  { prefix: "e4 e6 d4 d5 Nc3 Bb4", eco: "C15", name: "French Defense: Winawer" },
  { prefix: "e4 e6 d4 d5 Nd2", eco: "C03", name: "French Defense: Tarrasch" },
  { prefix: "e4 e6 d4 d5 e5", eco: "C02", name: "French Defense: Advance" },
  { prefix: "e4 e6 d4 d5", eco: "C00", name: "French Defense" },
  { prefix: "e4 c6 d4 d5 e5", eco: "B12", name: "Caro-Kann Defense: Advance" },
  { prefix: "e4 c6 d4 d5 Nc3 dxe4", eco: "B18", name: "Caro-Kann Defense: Classical" },
  { prefix: "e4 c6 d4 d5", eco: "B12", name: "Caro-Kann Defense" },
  { prefix: "e4 d5", eco: "B01", name: "Scandinavian Defense" },
  { prefix: "e4 Nf6", eco: "B02", name: "Alekhine's Defense" },
  { prefix: "e4 d6 d4 Nf6", eco: "B07", name: "Pirc Defense" },
  { prefix: "e4 g6", eco: "B06", name: "Modern Defense" },
  { prefix: "d4 d5 c4 e6 Nc3 Nf6", eco: "D37", name: "Queen's Gambit Declined" },
  { prefix: "d4 d5 c4 e6", eco: "D30", name: "Queen's Gambit Declined" },
  { prefix: "d4 d5 c4 c6", eco: "D10", name: "Slav Defense" },
  { prefix: "d4 d5 c4 dxc4", eco: "D20", name: "Queen's Gambit Accepted" },
  { prefix: "d4 d5 c4", eco: "D06", name: "Queen's Gambit" },
  { prefix: "d4 Nf6 c4 g6 Nc3 d5", eco: "D80", name: "Grünfeld Defense" },
  { prefix: "d4 Nf6 c4 g6 Nc3 Bg7", eco: "E60", name: "King's Indian Defense" },
  { prefix: "d4 Nf6 c4 e6 Nc3 Bb4", eco: "E20", name: "Nimzo-Indian Defense" },
  { prefix: "d4 Nf6 c4 e6 g3", eco: "E00", name: "Catalan Opening" },
  { prefix: "d4 Nf6 c4 c5", eco: "A60", name: "Benoni Defense" },
  { prefix: "d4 Nf6 Bg5", eco: "A45", name: "Trompowsky Attack" },
  { prefix: "d4 d5 Bf4", eco: "D02", name: "London System" },
  { prefix: "d4 f5", eco: "A80", name: "Dutch Defense" },
  { prefix: "c4 e5", eco: "A20", name: "English Opening: Reversed Sicilian" },
  { prefix: "c4 Nf6", eco: "A15", name: "English Opening: Anglo-Indian" },
  { prefix: "c4", eco: "A10", name: "English Opening" },
  { prefix: "Nf3 d5", eco: "A06", name: "Réti Opening" },
  { prefix: "f4", eco: "A02", name: "Bird's Opening" },
  { prefix: "e4 e5", eco: "C20", name: "King's Pawn Game" },
  { prefix: "d4 d5", eco: "D00", name: "Queen's Pawn Game" },
  { prefix: "e4", eco: "B00", name: "King's Pawn Opening" },
  { prefix: "d4", eco: "A40", name: "Queen's Pawn Opening" },
];

export function detectChessOpening(moves: Array<{ san: string }>): { eco: string; name: string } | null {
  if (moves.length === 0) return null;
  const line = moves.slice(0, 12).map((m) => m.san).join(" ");
  for (const entry of OPENING_BOOK) {
    if (line === entry.prefix || line.startsWith(`${entry.prefix} `)) {
      return { eco: entry.eco, name: entry.name };
    }
  }
  return null;
}

export function computeGamePhase(fen: string, ply: number): "OPENING" | "MIDDLEGAME" | "ENDGAME" {
  const boardPart = fen.split(" ")[0] ?? "";
  const values: Record<string, number> = { q: 9, r: 5, b: 3, n: 3 };
  let totalNonPawnMaterial = 0;
  for (const ch of boardPart) {
    const lower = ch.toLowerCase();
    if (lower in values) totalNonPawnMaterial += values[lower];
  }
  if (totalNonPawnMaterial <= 24) return "ENDGAME";
  if (ply <= 16) return "OPENING";
  return "MIDDLEGAME";
}

export function detectChessEndgame(fen: string): string | null {
  const boardPart = fen.split(" ")[0] ?? "";
  const counts: Record<string, number> = { Q: 0, R: 0, B: 0, N: 0, P: 0, q: 0, r: 0, b: 0, n: 0, p: 0 };
  const bishopColors: { w: number[]; b: number[] } = { w: [], b: [] };
  let rank = 7;
  let file = 0;
  for (const ch of boardPart) {
    if (ch === "/") {
      rank -= 1;
      file = 0;
      continue;
    }
    if (ch >= "1" && ch <= "8") {
      file += Number(ch);
      continue;
    }
    if (ch in counts) counts[ch] += 1;
    if (ch === "B") bishopColors.w.push((file + rank) % 2);
    if (ch === "b") bishopColors.b.push((file + rank) % 2);
    file += 1;
  }

  const wNonPawn = counts.Q * 9 + counts.R * 5 + counts.B * 3 + counts.N * 3;
  const bNonPawn = counts.q * 9 + counts.r * 5 + counts.b * 3 + counts.n * 3;
  if (wNonPawn + bNonPawn > 24) return null;

  const totalQ = counts.Q + counts.q;
  const totalR = counts.R + counts.r;
  const totalB = counts.B + counts.b;
  const totalN = counts.N + counts.n;
  const totalP = counts.P + counts.p;

  if (totalQ === 0 && totalR === 0 && totalB === 0 && totalN === 0) return "Pawn Endgame";
  if (totalQ === 0 && totalR > 0 && totalB === 0 && totalN === 0) {
    return totalP > 0 ? "Rook & Pawn Endgame" : "Rook Endgame";
  }
  if (totalQ > 0 && totalR === 0 && totalB === 0 && totalN === 0) {
    return totalP > 0 ? "Queen & Pawn Endgame" : "Queen Endgame";
  }
  if (totalQ === 0 && totalR === 0) {
    if ((counts.B === 2 && counts.b === 0) || (counts.b === 2 && counts.B === 0)) {
      return "Two Bishops Endgame";
    }
    if (counts.B === 1 && counts.b === 1 && totalN === 0) {
      return bishopColors.w[0] !== bishopColors.b[0]
        ? "Opposite-Colored Bishops Endgame"
        : "Same-Colored Bishops Endgame";
    }
    if (totalB > 0 && totalN === 0) return "Bishop Endgame";
    if (totalN > 0 && totalB === 0) return "Knight Endgame";
    return "Bishop & Knight Endgame";
  }
  if (totalQ === 0 && totalR > 0 && (totalB > 0 || totalN > 0)) {
    return "Rook & Minor Piece Endgame";
  }
  return "Endgame";
}

export function detectCheckmatePatternFromFen(
  fenAfter: string,
  color: "w" | "b",
  piece: string,
  to: string,
  ply: number
): string | null {
  try {
    const chessAfter = new Chess(fenAfter);
    if (!chessAfter.isCheckmate()) return null;
    if (ply <= 4 && (to === "h4" || to === "h5")) return "Fool's Mate";
    if (ply <= 8 && (to === "f7" || to === "f2") && piece === "q") return "Scholar's Mate";
    const oppColor = color === "w" ? "b" : "w";
    const board = chessAfter.board();
    if (piece === "n") {
      for (let r = 0; r < 8; r++) {
        for (let f = 0; f < 8; f++) {
          const sq = board[r][f];
          if (sq && sq.type === "k" && sq.color === oppColor) {
            const adj = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
            const boxed = adj.every(([dr, dc]) => {
              const nr = r + dr;
              const nc = f + dc;
              if (nr < 0 || nr > 7 || nc < 0 || nc > 7) return true;
              const neighbor = board[nr][nc];
              return Boolean(neighbor && neighbor.color === oppColor);
            });
            if (boxed) return "Smothered Mate";
          }
        }
      }
    }
    if (piece === "r" || piece === "q") {
      const toRank = Number(to[1]);
      if ((color === "w" && toRank === 8) || (color === "b" && toRank === 1)) {
        const targetRow = color === "w" ? 0 : 7;
        const pawnRow = color === "w" ? 1 : 6;
        const kingCol = board[targetRow].findIndex((p) => p?.type === "k" && p.color === oppColor);
        if (kingCol >= 0) {
          const pawnsAhead = [-1, 0, 1].filter((dc) => {
            const c = kingCol + dc;
            if (c < 0 || c > 7) return true;
            const p = board[pawnRow][c];
            return Boolean(p && p.type === "p" && p.color === oppColor);
          }).length;
          if (pawnsAhead >= 2) return "Back-Rank Mate";
        }
        const rq = board.flat().filter((p) => p && p.color === color && (p.type === "r" || p.type === "q")).length;
        if (rq >= 2) return "Ladder Mate";
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function detectTacticsFromFen(
  fenAfter: string,
  color: "w" | "b",
  piece: string,
  to: string
): string[] {
  try {
    const chessAfter = new Chess(fenAfter);
    const tactics: string[] = [];
    const oppColor = color === "w" ? "b" : "w";
    const board = chessAfter.board();
    const vals: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
    const toFile = to.charCodeAt(0) - 97;
    const toRank = 8 - Number(to[1]);

    const targets: Array<{ type: string }> = [];
    const addIfEnemy = (r: number, f: number) => {
      if (r < 0 || r > 7 || f < 0 || f > 7) return false;
      const cell = board[r][f];
      if (!cell) return true;
      if (cell.color === oppColor) targets.push({ type: cell.type });
      return false;
    };

    if (piece === "n") {
      for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
        addIfEnemy(toRank + dr, toFile + dc);
      }
    } else if (piece === "p") {
      const dir = color === "w" ? -1 : 1;
      addIfEnemy(toRank + dir, toFile - 1);
      addIfEnemy(toRank + dir, toFile + 1);
    } else {
      const dirs: Array<[number, number]> = [];
      if (piece === "b" || piece === "q") dirs.push([-1,-1],[-1,1],[1,-1],[1,1]);
      if (piece === "r" || piece === "q") dirs.push([-1,0],[1,0],[0,-1],[0,1]);
      for (const [dr, dc] of dirs) {
        let r = toRank + dr;
        let f = toFile + dc;
        while (r >= 0 && r <= 7 && f >= 0 && f <= 7) {
          if (!addIfEnemy(r, f)) break;
          r += dr;
          f += dc;
        }
      }
    }

    const highTargets = targets.filter((t) => vals[t.type] >= 5 || vals[t.type] > (vals[piece] ?? 1));
    if (highTargets.length >= 2) {
      tactics.push(
        targets.some((t) => t.type === "k") && targets.some((t) => t.type === "q") ? "Royal Fork" : "Fork"
      );
    } else if (targets.some((t) => t.type === "q")) {
      tactics.push("Queen Attack");
    }

    if (piece === "b" || piece === "r" || piece === "q") {
      const dirs: Array<[number, number]> = [];
      if (piece === "b" || piece === "q") dirs.push([-1,-1],[-1,1],[1,-1],[1,1]);
      if (piece === "r" || piece === "q") dirs.push([-1,0],[1,0],[0,-1],[0,1]);
      for (const [dr, dc] of dirs) {
        let r = toRank + dr;
        let f = toFile + dc;
        let firstEnemy: { type: string } | null = null;
        while (r >= 0 && r <= 7 && f >= 0 && f <= 7) {
          const cell = board[r][f];
          if (cell) {
            if (cell.color !== oppColor) break;
            if (!firstEnemy) firstEnemy = { type: cell.type };
            else {
              if ((cell.type === "k" || cell.type === "q") && vals[firstEnemy.type] < vals[cell.type]) {
                tactics.push("Pin");
              }
              break;
            }
          }
          r += dr;
          f += dc;
        }
      }
    }
    return Array.from(new Set(tactics));
  } catch {
    return [];
  }
}

export function formatChessMoveCommentary(
  move: Chess7MoveRecord,
  whiteName: string,
  blackName: string
): string {
  const player = move.color === "w" ? whiteName : blackName;
  if (move.isCheckmate) {
    const pat = move.checkmatePattern ? ` (${move.checkmatePattern}!)` : "";
    return `CHECKMATE!${pat} ${player} plays ${move.san} and wins!`;
  }
  const tags = move.tactics && move.tactics.length > 0 ? ` — ${move.tactics.join(" + ")}!` : "";
  const chk = move.isCheck ? " — Check!" : "";
  return `${player} plays ${move.san}${tags}${chk}`;
}
