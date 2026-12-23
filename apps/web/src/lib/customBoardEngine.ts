export type PieceColor = "w" | "b";
export type PieceType = "k" | "q" | "r" | "b" | "n" | "p" | "a" | "h" | "c";

export const FAIRY_PIECE_META: Record<"a" | "h" | "c", { name: string; badge: string; desc: string }> = {
  a: { name: "Amazon", badge: "A", desc: "Queen + Knight" },
  h: { name: "Archbishop", badge: "H", desc: "Bishop + Knight" },
  c: { name: "Chancellor", badge: "C", desc: "Rook + Knight" },
};

export interface CustomPiece {
  color: PieceColor;
  type: PieceType;
}

export interface CustomBoardState {
  size: number; // 4..256
  grid: (CustomPiece | null)[][]; // [row][col], row 0 = top (Black side), row size-1 = bottom (White side)
  turn: PieceColor;
  moveCount: number;
  halfmoveClock: number;
  promotionPiece?: PieceType;
}

export interface CustomMove {
  fromR: number;
  fromC: number;
  toR: number;
  toC: number;
  promotion?: PieceType;
  captured?: CustomPiece | null;
}

export interface CustomSearchResult {
  move: CustomMove | null;
  cpWhite: number; // positive = White advantage
  mate: number | null;
  depth: number;
  engine: "STOCKFISH_19" | "NXN_ALPHA_BETA" | "LARGE_TACTICAL";
}

export interface HypotheticalPreset {
  id: string;
  title: string;
  subtitle: string;
  size: number;
  build: () => CustomBoardState;
}

const PIECE_VALUES: Record<PieceType, number> = {
  p: 100,
  n: 320,
  b: 340,
  r: 500,
  h: 820,
  c: 880,
  q: 950,
  a: 1250,
  k: 20000,
};

export function createEmptyCustomBoard(size: number): CustomBoardState {
  return {
    size,
    grid: Array.from({ length: size }, () => Array.from({ length: size }, () => null)),
    turn: "w",
    moveCount: 0,
    halfmoveClock: 0,
  };
}

export function cloneCustomBoard(state: CustomBoardState): CustomBoardState {
  return {
    size: state.size,
    grid: state.grid.map((row) => row.map((cell) => (cell ? { ...cell } : null))),
    turn: state.turn,
    moveCount: state.moveCount,
    halfmoveClock: state.halfmoveClock,
    promotionPiece: state.promotionPiece,
  };
}

export function countKings(state: CustomBoardState): { w: number; b: number } {
  let w = 0;
  let b = 0;
  for (let r = 0; r < state.size; r++) {
    for (let c = 0; c < state.size; c++) {
      const p = state.grid[r][c];
      if (p?.type === "k") {
        if (p.color === "w") w++;
        else b++;
      }
    }
  }
  return { w, b };
}

export function computeMaterialScore(state: CustomBoardState): { white: number; black: number } {
  let white = 0;
  let black = 0;
  const vals: Record<PieceType, number> = { p: 1, n: 3, b: 3, r: 5, h: 8, c: 9, q: 9, a: 12, k: 0 };
  for (let r = 0; r < state.size; r++) {
    for (let c = 0; c < state.size; c++) {
      const p = state.grid[r][c];
      if (!p) continue;
      if (p.color === "w") white += vals[p.type];
      else black += vals[p.type];
    }
  }
  return { white, black };
}

/** Stockfish stops with an error on armies larger than a normal chess set. */
export function canUseStockfish8x8(state: CustomBoardState): boolean {
  if (state.size !== 8) return false;
  const pieces = { w: 0, b: 0 };
  const pawns = { w: 0, b: 0 };
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = state.grid[r]?.[c];
      if (!piece) continue;
      if (piece.type === "a" || piece.type === "h" || piece.type === "c") return false;
      pieces[piece.color] += 1;
      if (piece.type === "p") pawns[piece.color] += 1;
    }
  }
  if (Math.max(pieces.w, pieces.b) > 16 || Math.max(pawns.w, pawns.b) > 8) return false;
  const kings = countKings(state);
  return kings.w === 1 && kings.b === 1;
}

export function stateToFen8x8(state: CustomBoardState): string {
  const rows: string[] = [];
  for (let r = 0; r < 8; r++) {
    let empty = 0;
    let line = "";
    for (let c = 0; c < 8; c++) {
      const p = state.grid[r][c];
      if (!p) {
        empty++;
      } else {
        if (empty > 0) {
          line += String(empty);
          empty = 0;
        }
        line += p.color === "w" ? p.type.toUpperCase() : p.type;
      }
    }
    if (empty > 0) line += String(empty);
    rows.push(line);
  }
  const fullmove = Math.floor(state.moveCount / 2) + 1;
  return `${rows.join("/")} ${state.turn} - - ${state.halfmoveClock} ${fullmove}`;
}

export function squareName(size: number, r: number, c: number): string {
  const file = String.fromCharCode(97 + c);
  const rank = size - r;
  return `${file}${rank}`;
}

export function formatCustomMoveLabel(size: number, mv: CustomMove, piece: CustomPiece | null): string {
  const prefix = piece && piece.type !== "p" ? piece.type.toUpperCase() : "";
  const cap = mv.captured ? "x" : "";
  const promo = mv.promotion ? `=${mv.promotion.toUpperCase()}` : "";
  return `${prefix}${squareName(size, mv.fromR, mv.fromC)}${cap || "-"}${squareName(size, mv.toR, mv.toC)}${promo}`;
}

export function isSquareAttacked(
  grid: (CustomPiece | null)[][],
  size: number,
  targetR: number,
  targetC: number,
  byColor: PieceColor
): boolean {
  // Pawn attacks
  const pawnDir = byColor === "w" ? 1 : -1; // attacker sits at targetR + pawnDir
  const pr = targetR + pawnDir;
  if (pr >= 0 && pr < size) {
    for (const dc of [-1, 1]) {
      const pc = targetC + dc;
      if (pc >= 0 && pc < size) {
        const p = grid[pr][pc];
        if (p && p.color === byColor && p.type === "p") return true;
      }
    }
  }

  // Knight attacks
  const knightDeltas = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1],
  ];
  for (const [dr, dc] of knightDeltas) {
    const nr = targetR + dr;
    const nc = targetC + dc;
    if (nr >= 0 && nr < size && nc >= 0 && nc < size) {
      const p = grid[nr][nc];
      if (p && p.color === byColor && (p.type === "n" || p.type === "a" || p.type === "h" || p.type === "c")) return true;
    }
  }

  // King attacks
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = targetR + dr;
      const nc = targetC + dc;
      if (nr >= 0 && nr < size && nc >= 0 && nc < size) {
        const p = grid[nr][nc];
        if (p && p.color === byColor && p.type === "k") return true;
      }
    }
  }

  // Orthogonal rays (Rook / Queen)
  const ortho = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  for (const [dr, dc] of ortho) {
    let nr = targetR + dr;
    let nc = targetC + dc;
    while (nr >= 0 && nr < size && nc >= 0 && nc < size) {
      const p = grid[nr][nc];
      if (p) {
        if (p.color === byColor && (p.type === "r" || p.type === "q" || p.type === "a" || p.type === "c")) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  // Diagonal rays (Bishop / Queen)
  const diag = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  for (const [dr, dc] of diag) {
    let nr = targetR + dr;
    let nc = targetC + dc;
    while (nr >= 0 && nr < size && nc >= 0 && nc < size) {
      const p = grid[nr][nc];
      if (p) {
        if (p.color === byColor && (p.type === "b" || p.type === "q" || p.type === "a" || p.type === "h")) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  return false;
}

export function findKingPos(
  grid: (CustomPiece | null)[][],
  size: number,
  color: PieceColor
): [number, number] | null {
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const p = grid[r][c];
      if (p && p.color === color && p.type === "k") return [r, c];
    }
  }
  return null;
}

export function isInCheck(state: CustomBoardState, color: PieceColor): boolean {
  const kPos = findKingPos(state.grid, state.size, color);
  if (!kPos) return false;
  return isSquareAttacked(state.grid, state.size, kPos[0], kPos[1], color === "w" ? "b" : "w");
}

function generatePseudoMoves(state: CustomBoardState, color: PieceColor): CustomMove[] {
  const { size, grid } = state;
  const moves: CustomMove[] = [];

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const p = grid[r][c];
      if (!p || p.color !== color) continue;

      if (p.type === "p") {
        const dir = color === "w" ? -1 : 1;
        const promoRank = color === "w" ? 0 : size - 1;
        const startRankA = color === "w" ? size - 2 : 1;
        const startRankB = color === "w" ? size - 3 : 2;
        const nr = r + dir;
        if (nr >= 0 && nr < size) {
          if (!grid[nr][c]) {
            moves.push({
              fromR: r,
              fromC: c,
              toR: nr,
              toC: c,
              promotion: nr === promoRank ? (state.promotionPiece ?? "q") : undefined,
            });
            // Allow 2-square push from home pawn ranks on large boards
            const nr2 = r + dir * 2;
            if (
              (r === startRankA || (size >= 10 && r === startRankB)) &&
              nr2 >= 0 &&
              nr2 < size &&
              !grid[nr2][c]
            ) {
              moves.push({ fromR: r, fromC: c, toR: nr2, toC: c });
            }
          }
          for (const dc of [-1, 1]) {
            const nc = c + dc;
            if (nc >= 0 && nc < size) {
              const target = grid[nr][nc];
              if (target && target.color !== color) {
                moves.push({
                  fromR: r,
                  fromC: c,
                  toR: nr,
                  toC: nc,
                  captured: target,
                  promotion: nr === promoRank ? (state.promotionPiece ?? "q") : undefined,
                });
              }
            }
          }
        }
      } else if (p.type === "n" || p.type === "a" || p.type === "h" || p.type === "c") {
        const deltas = [
          [-2, -1], [-2, 1], [-1, -2], [-1, 2],
          [1, -2], [1, 2], [2, -1], [2, 1],
        ];
        for (const [dr, dc] of deltas) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < size && nc >= 0 && nc < size) {
            const target = grid[nr][nc];
            if (!target || target.color !== color) {
              moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, captured: target });
            }
          }
        }
        if (p.type !== "n") {
          const slideDirs =
            p.type === "c"
              ? [[-1, 0], [1, 0], [0, -1], [0, 1]]
              : p.type === "h"
                ? [[-1, -1], [-1, 1], [1, -1], [1, 1]]
                : [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];
          for (const [dr, dc] of slideDirs) {
            let nr = r + dr;
            let nc = c + dc;
            while (nr >= 0 && nr < size && nc >= 0 && nc < size) {
              const target = grid[nr][nc];
              if (!target) {
                moves.push({ fromR: r, fromC: c, toR: nr, toC: nc });
              } else {
                if (target.color !== color) {
                  moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, captured: target });
                }
                break;
              }
              nr += dr;
              nc += dc;
            }
          }
        }
      } else if (p.type === "k") {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (dr === 0 && dc === 0) continue;
            const nr = r + dr;
            const nc = c + dc;
            if (nr >= 0 && nr < size && nc >= 0 && nc < size) {
              const target = grid[nr][nc];
              if (!target || target.color !== color) {
                moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, captured: target });
              }
            }
          }
        }
      } else {
        const dirs =
          p.type === "r"
            ? [[-1, 0], [1, 0], [0, -1], [0, 1]]
            : p.type === "b"
              ? [[-1, -1], [-1, 1], [1, -1], [1, 1]]
              : [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];
        for (const [dr, dc] of dirs) {
          let nr = r + dr;
          let nc = c + dc;
          while (nr >= 0 && nr < size && nc >= 0 && nc < size) {
            const target = grid[nr][nc];
            if (!target) {
              moves.push({ fromR: r, fromC: c, toR: nr, toC: nc });
            } else {
              if (target.color !== color) {
                moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, captured: target });
              }
              break;
            }
            nr += dr;
            nc += dc;
          }
        }
      }
    }
  }

  return moves;
}

export function applyCustomMove(state: CustomBoardState, mv: CustomMove): CustomBoardState {
  const next = cloneCustomBoard(state);
  const piece = next.grid[mv.fromR][mv.fromC];
  if (!piece) return next;
  next.grid[mv.fromR][mv.fromC] = null;
  next.grid[mv.toR][mv.toC] = mv.promotion
    ? { color: piece.color, type: mv.promotion }
    : piece;
  next.turn = state.turn === "w" ? "b" : "w";
  next.moveCount = state.moveCount + 1;
  next.halfmoveClock = piece.type === "p" || mv.captured ? 0 : state.halfmoveClock + 1;
  return next;
}

export function generateLegalCustomMoves(state: CustomBoardState): CustomMove[] {
  const pseudo = generatePseudoMoves(state, state.turn);
  const hasKing = findKingPos(state.grid, state.size, state.turn) !== null;
  if (!hasKing) return pseudo;

  const opp: PieceColor = state.turn === "w" ? "b" : "w";
  const legal: CustomMove[] = [];
  for (const mv of pseudo) {
    const moved = applyCustomMove(state, mv);
    const kPos = findKingPos(moved.grid, moved.size, state.turn);
    if (!kPos || !isSquareAttacked(moved.grid, moved.size, kPos[0], kPos[1], opp)) {
      legal.push(mv);
    }
  }
  return legal;
}

export function getCustomPositionKey(state: CustomBoardState): string {
  const rows: string[] = [];
  for (let r = 0; r < state.size; r++) {
    let line = "";
    let empty = 0;
    for (let c = 0; c < state.size; c++) {
      const p = state.grid[r][c];
      if (!p) {
        empty++;
      } else {
        if (empty > 0) {
          line += String(empty);
          empty = 0;
        }
        line += p.color === "w" ? p.type.toUpperCase() : p.type;
      }
    }
    if (empty > 0) line += String(empty);
    rows.push(line);
  }
  return `${rows.join("/")}:${state.turn}`;
}

export function getCustomGameStatus(
  state: CustomBoardState,
  positionCounts?: Record<string, number>
): {
  over: boolean;
  winner: PieceColor | "DRAW" | null;
  reason: string | null;
} {
  let whitePieces = 0;
  let blackPieces = 0;
  for (let r = 0; r < state.size; r++) {
    for (let c = 0; c < state.size; c++) {
      const p = state.grid[r][c];
      if (p?.color === "w") whitePieces++;
      else if (p?.color === "b") blackPieces++;
    }
  }
  if (whitePieces === 0) return { over: true, winner: "b", reason: "All White pieces captured" };
  if (blackPieces === 0) return { over: true, winner: "w", reason: "All Black pieces captured" };
  if (state.halfmoveClock >= 100) return { over: true, winner: "DRAW", reason: "50-Move Rule" };

  if (positionCounts) {
    const key = getCustomPositionKey(state);
    if ((positionCounts[key] ?? 0) >= 3) {
      return { over: true, winner: "DRAW", reason: "Threefold Repetition" };
    }
  }

  const legal = generateLegalCustomMoves(state);
  if (legal.length === 0) {
    if (isInCheck(state, state.turn)) {
      return {
        over: true,
        winner: state.turn === "w" ? "b" : "w",
        reason: "Checkmate",
      };
    }
    return { over: true, winner: "DRAW", reason: "Stalemate" };
  }
  return { over: false, winner: null, reason: null };
}

function evaluateCustomBoard(state: CustomBoardState): number {
  let score = 0;
  const center = (state.size - 1) / 2;
  const pieces = getSparsePieces(state);
  const totalPieces = pieces.length;

  for (const p of pieces) {
    let val = PIECE_VALUES[p.type];
    if (p.type === "p") {
      // Realistic pawn advancement bonus (scales with board size, capped below minor piece)
      const progressRatio = (p.color === "w" ? state.size - 1 - p.r : p.r) / Math.max(1, state.size - 1);
      val += Math.round(progressRatio * progressRatio * 95);
    } else if (p.type !== "k") {
      const distCenter = Math.abs(p.r - center) + Math.abs(p.c - center);
      val += Math.max(0, Math.round((state.size - distCenter) * 3));
      // Encourage pieces to close distance to enemy pieces in endgames
      if (totalPieces <= 14) {
        let minD = Infinity;
        for (const ep of pieces) {
          if (ep.color === p.color) continue;
          const d = Math.abs(p.r - ep.r) + Math.abs(p.c - ep.c);
          if (d < minD) minD = d;
        }
        if (minD < Infinity) val += Math.max(0, (state.size * 2 - minD) * 2);
      }
    } else if (totalPieces <= 12) {
      // Endgame King activity: approach enemy pawns/pieces instead of hiding in corner
      let minD = Infinity;
      for (const ep of pieces) {
        if (ep.color === p.color || ep.type === "k") continue;
        const d = Math.abs(p.r - ep.r) + Math.abs(p.c - ep.c);
        if (d < minD) minD = d;
      }
      if (minD < Infinity) val += Math.max(0, (state.size * 2 - minD) * 3);
    }
    score += p.color === "w" ? val : -val;
  }
  return state.turn === "w" ? score : -score;
}

function orderMoves(moves: CustomMove[]): CustomMove[] {
  return moves.sort((a, b) => {
    const sa = (a.captured ? PIECE_VALUES[a.captured.type] * 10 : 0) + (a.promotion ? 900 : 0);
    const sb = (b.captured ? PIECE_VALUES[b.captured.type] * 10 : 0) + (b.promotion ? 900 : 0);
    return sb - sa;
  });
}

export function findBestCustomAlphaBetaMove(
  state: CustomBoardState,
  timeBudgetMs = 400,
  positionCounts?: Record<string, number>
): CustomSearchResult {
  if (state.size > 16) {
    return findBestLargeBoardMove(state);
  }
  const start = performance.now();
  const legal = orderMoves(generateLegalCustomMoves(state));
  if (legal.length === 0) {
    const st = getCustomGameStatus(state, positionCounts);
    const cpWhite = st.winner === "w" ? 10000 : st.winner === "b" ? -10000 : 0;
    return { move: null, cpWhite, mate: st.reason === "Checkmate" ? 0 : null, depth: 0, engine: "NXN_ALPHA_BETA" };
  }

  let bestMove = legal[0];
  let bestScore = evaluateCustomBoard(state);
  let completedDepth = 1;
  let aborted = false;

  const negamax = (s: CustomBoardState, depth: number, alpha: number, beta: number): number => {
    if (performance.now() - start > timeBudgetMs) {
      aborted = true;
      return evaluateCustomBoard(s);
    }
    if (depth === 0) return evaluateCustomBoard(s);

    const moves = orderMoves(generateLegalCustomMoves(s));
    if (moves.length === 0) {
      return isInCheck(s, s.turn) ? -50000 - depth : 0;
    }

    let maxVal = -999999;
    for (const mv of moves) {
      const child = applyCustomMove(s, mv);
      const val = -negamax(child, depth - 1, -beta, -alpha);
      if (aborted) return maxVal;
      if (val > maxVal) maxVal = val;
      if (val > alpha) alpha = val;
      if (alpha >= beta) break;
    }
    return maxVal;
  };

  const maxDepth = state.size >= 12 ? 3 : 4;
  for (let d = 1; d <= maxDepth; d++) {
    let curBest = legal[0];
    let curBestVal = -999999;
    let alpha = -999999;
    const beta = 999999;
    for (const mv of legal) {
      const child = applyCustomMove(state, mv);
      let val = -negamax(child, d - 1, -beta, -alpha);
      if (aborted) break;
      // Avoid repeating positions when ahead
      if (positionCounts && val > 50) {
        const cKey = getCustomPositionKey(child);
        if ((positionCounts[cKey] ?? 0) >= 1) val -= 80;
      }
      if (val > curBestVal) {
        curBestVal = val;
        curBest = mv;
      }
      if (val > alpha) alpha = val;
    }
    if (aborted) break;
    bestMove = curBest;
    bestScore = curBestVal;
    completedDepth = d;
    if (Math.abs(bestScore) > 40000) break;
  }

  const cpWhite = state.turn === "w" ? bestScore : -bestScore;
  return {
    move: bestMove,
    cpWhite,
    mate: Math.abs(bestScore) > 40000 ? (cpWhite > 0 ? 1 : -1) : null,
    depth: completedDepth,
    engine: "NXN_ALPHA_BETA",
  };
}

interface SparsePiece {
  r: number;
  c: number;
  color: PieceColor;
  type: PieceType;
}

function getSparsePieces(state: CustomBoardState): SparsePiece[] {
  const list: SparsePiece[] = [];
  for (let r = 0; r < state.size; r++) {
    const row = state.grid[r];
    for (let c = 0; c < state.size; c++) {
      const p = row[c];
      if (p) list.push({ r, c, color: p.color, type: p.type });
    }
  }
  return list;
}

export function findBestLargeBoardMove(state: CustomBoardState): CustomSearchResult {
  const pieces = getSparsePieces(state);
  const myPieces = pieces.filter((p) => p.color === state.turn);
  const enemyPieces = pieces.filter((p) => p.color !== state.turn);
  const opp: PieceColor = state.turn === "w" ? "b" : "w";

  // Compute net material evaluation for eval bar
  let matDiff = 0;
  for (const p of pieces) {
    if (p.type === "k") continue;
    matDiff += p.color === "w" ? PIECE_VALUES[p.type] : -PIECE_VALUES[p.type];
  }

  const legal = generateLegalCustomMoves(state);
  if (legal.length === 0) {
    const st = getCustomGameStatus(state);
    const cpWhite = st.winner === "w" ? 10000 : st.winner === "b" ? -10000 : 0;
    return {
      move: null,
      cpWhite,
      mate: st.reason === "Checkmate" ? 0 : null,
      depth: 0,
      engine: "LARGE_TACTICAL",
    };
  }

  // Sample if branching factor is huge (e.g., 256x256 with multiple Queens)
  const sorted = orderMoves(legal);
  const candidates = sorted.length > 260 ? sorted.slice(0, 260) : sorted;

  let bestMove = candidates[0];
  let bestHeuristic = -Infinity;

  // Precompute enemy positions for fast distance-to-target hunting
  const enemyCount = enemyPieces.length;
  for (const mv of candidates) {
    const moving = state.grid[mv.fromR][mv.fromC];
    if (!moving) continue;

    let h = 0;
    if (mv.captured) {
      h += PIECE_VALUES[mv.captured.type] * 12;
    }
    if (mv.promotion) {
      h += 950;
    }

    // Distance to nearest enemy piece (so Queens/Rooks actively hunt down 256 pawns!)
    if (enemyCount > 0) {
      let minDist = Infinity;
      const sampleStep = enemyCount > 40 ? Math.ceil(enemyCount / 40) : 1;
      for (let i = 0; i < enemyCount; i += sampleStep) {
        const ep = enemyPieces[i];
        const d = Math.abs(mv.toR - ep.r) + Math.abs(mv.toC - ep.c);
        if (d < minDist) minDist = d;
      }
      const prevDist = (() => {
        let md = Infinity;
        for (let i = 0; i < enemyCount; i += sampleStep) {
          const ep = enemyPieces[i];
          const d = Math.abs(mv.fromR - ep.r) + Math.abs(mv.fromC - ep.c);
          if (d < md) md = d;
        }
        return md;
      })();
      h += (prevDist - minDist) * 18;
    }

    if (moving.type === "p") {
      const progress = moving.color === "w" ? mv.fromR - mv.toR : mv.toR - mv.fromR;
      h += progress * 25;
    }

    // Tactical safety check: avoid hanging a high-value piece to a pawn/minor capture
    const nextState = applyCustomMove(state, mv);
    if (isSquareAttacked(nextState.grid, nextState.size, mv.toR, mv.toC, opp)) {
      const capturedVal = mv.captured ? PIECE_VALUES[mv.captured.type] : 0;
      if (capturedVal < PIECE_VALUES[moving.type]) {
        h -= PIECE_VALUES[moving.type] * 6;
      }
    }
    if (isInCheck(nextState, opp)) {
      h += 180;
    }

    // Small tie-breaker jitter among equal moves so battles stay dynamic
    h += Math.random() * 4;
    if (h > bestHeuristic) {
      bestHeuristic = h;
      bestMove = mv;
    }
  }

  return {
    move: bestMove,
    cpWhite: matDiff,
    mate: null,
    depth: 1,
    engine: "LARGE_TACTICAL",
  };
}

export function buildArmyScenario(opts: {
  size: number;
  whiteType: PieceType;
  whiteCount: number;
  blackType: PieceType;
  blackCount: number;
  includeKings: boolean;
}): CustomBoardState {
  const size = Math.max(4, Math.min(256, Math.round(opts.size)));
  const s = createEmptyCustomBoard(size);

  if (opts.includeKings) {
    s.grid[0][Math.floor(size / 2)] = { color: "b", type: "k" };
    s.grid[size - 1][Math.floor(size / 2)] = { color: "w", type: "k" };
  }

  // Place Black army from top rows downward
  let bLeft = Math.max(0, Math.min(size * Math.floor(size / 2) - 1, opts.blackCount));
  for (let r = 0; r < Math.floor(size / 2) && bLeft > 0; r++) {
    for (let c = 0; c < size && bLeft > 0; c++) {
      if (s.grid[r][c]) continue;
      s.grid[r][c] = { color: "b", type: opts.blackType };
      bLeft--;
    }
  }

  // Place White army from bottom rows upward
  let wLeft = Math.max(0, Math.min(size * Math.floor(size / 2) - 1, opts.whiteCount));
  for (let r = size - 1; r >= Math.ceil(size / 2) && wLeft > 0; r--) {
    for (let c = 0; c < size && wLeft > 0; c++) {
      if (s.grid[r][c]) continue;
      s.grid[r][c] = { color: "w", type: opts.whiteType };
      wLeft--;
    }
  }

  return s;
}

export async function findBestStockfish8x8Move(
  state: CustomBoardState,
  thinkMs = 350
): Promise<CustomSearchResult> {
  const fen = stateToFen8x8(state);
  return new Promise((resolve) => {
    const w = new Worker("/stockfish/stockfish-19-lite-single.js");
    let gotUci = false;
    let latestCp = 0;
    let latestMate: number | null = null;
    let latestDepth = 1;
    // If Stockfish crashes or stays silent, the built-in engine plays the move instead.
    const useBuiltIn = () => {
      clearTimeout(timer);
      w.terminate();
      resolve(findBestCustomAlphaBetaMove(state, thinkMs));
    };
    const timer = setTimeout(useBuiltIn, thinkMs + 10_000);
    w.onerror = useBuiltIn;

    const onMsg = (e: MessageEvent<string>) => {
      const line = typeof e.data === "string" ? e.data : String(e.data);
      if (!gotUci && line.includes("uciok")) {
        gotUci = true;
        w.postMessage("isready");
      } else if (gotUci && line.includes("readyok")) {
        w.postMessage(`position fen ${fen}`);
        w.postMessage(`go movetime ${thinkMs}`);
      } else if (line.startsWith("info ") && line.includes(" score ")) {
        const dM = /\bdepth (\d+)/.exec(line);
        if (dM) latestDepth = Number(dM[1]);
        const mM = /\bscore mate (-?\d+)/.exec(line);
        const cM = /\bscore cp (-?\d+)/.exec(line);
        if (mM) {
          const rm = Number(mM[1]);
          latestMate = state.turn === "b" ? -rm : rm;
          latestCp = latestMate > 0 ? 10000 : -10000;
        } else if (cM) {
          latestMate = null;
          latestCp = state.turn === "b" ? -Number(cM[1]) : Number(cM[1]);
        }
      } else if (line.startsWith("bestmove ")) {
        clearTimeout(timer);
        w.removeEventListener("message", onMsg);
        w.terminate();
        const uci = line.split(" ")[1];
        if (!uci || uci === "(none)" || uci.length < 4) {
          resolve({ move: null, cpWhite: latestCp, mate: latestMate, depth: latestDepth, engine: "STOCKFISH_19" });
          return;
        }
        const fromC = uci.charCodeAt(0) - 97;
        const fromR = 8 - Number(uci[1]);
        const toC = uci.charCodeAt(2) - 97;
        const toR = 8 - Number(uci[3]);
        const promotion = uci.length > 4 ? (uci[4] as PieceType) : undefined;
        const captured = state.grid[toR]?.[toC] ?? null;
        resolve({
          move: { fromR, fromC, toR, toC, promotion, captured },
          cpWhite: latestCp,
          mate: latestMate,
          depth: latestDepth,
          engine: "STOCKFISH_19",
        });
      }
    };
    w.addEventListener("message", onMsg);
    w.postMessage("uci");
  });
}

export const HYPOTHETICAL_PRESETS: HypotheticalPreset[] = [
  {
    id: "4q-vs-20p",
    title: "4 White Queens vs 20 Pawns",
    subtitle: "8×8 • Alpha-Beta vs Alpha-Beta",
    size: 8,
    build: () => {
      const s = createEmptyCustomBoard(8);
      // Black: King + 20 pawns across ranks 7, 6, and half of 5
      s.grid[0][4] = { color: "b", type: "k" };
      let placed = 0;
      for (let r = 1; r <= 3 && placed < 20; r++) {
        for (let c = 0; c < 8 && placed < 20; c++) {
          s.grid[r][c] = { color: "b", type: "p" };
          placed++;
        }
      }
      // White: King + 4 Queens
      s.grid[7][4] = { color: "w", type: "k" };
      s.grid[7][1] = { color: "w", type: "q" };
      s.grid[7][3] = { color: "w", type: "q" };
      s.grid[7][5] = { color: "w", type: "q" };
      s.grid[7][6] = { color: "w", type: "q" };
      return s;
    },
  },
  {
    id: "3q-vs-10b",
    title: "3 Black Queens vs 10 Bishops",
    subtitle: "8×8 • Stockfish 19 vs Stockfish 19",
    size: 8,
    build: () => {
      const s = createEmptyCustomBoard(8);
      s.grid[0][4] = { color: "b", type: "k" };
      s.grid[0][2] = { color: "b", type: "q" };
      s.grid[0][3] = { color: "b", type: "q" };
      s.grid[0][5] = { color: "b", type: "q" };

      s.grid[7][4] = { color: "w", type: "k" };
      const bishopCoords = [
        [7, 0], [7, 1], [7, 2], [7, 3], [7, 5], [7, 6], [7, 7],
        [6, 2], [6, 4], [6, 5],
      ];
      for (const [r, c] of bishopCoords) {
        s.grid[r][c] = { color: "w", type: "b" };
      }
      return s;
    },
  },
  {
    id: "kingless-horde",
    title: "4 Queens vs 24 Pawns (Kingless)",
    subtitle: "8×8 • Elimination Mode (Capture All)",
    size: 8,
    build: () => {
      const s = createEmptyCustomBoard(8);
      for (let r = 0; r <= 2; r++) {
        for (let c = 0; c < 8; c++) {
          s.grid[r][c] = { color: "b", type: "p" };
        }
      }
      s.grid[7][1] = { color: "w", type: "q" };
      s.grid[7][3] = { color: "w", type: "q" };
      s.grid[7][4] = { color: "w", type: "q" };
      s.grid[7][6] = { color: "w", type: "q" };
      return s;
    },
  },
  {
    id: "10x10-royal",
    title: "10×10 Royal Mega Chess",
    subtitle: "10×10 • 2 Queens, 4 Rooks, 10 Pawns",
    size: 10,
    build: () => {
      const s = createEmptyCustomBoard(10);
      const back: PieceType[] = ["r", "r", "n", "b", "q", "k", "q", "b", "n", "r"];
      for (let c = 0; c < 10; c++) {
        s.grid[0][c] = { color: "b", type: back[c] };
        s.grid[1][c] = { color: "b", type: "p" };
        s.grid[8][c] = { color: "w", type: "p" };
        s.grid[9][c] = { color: "w", type: back[c] };
      }
      return s;
    },
  },
  {
    id: "12x12-knights",
    title: "12×12 Knight Swarm vs 4 Queens",
    subtitle: "12×12 • 16 Knights vs 4 Queens + Kings",
    size: 12,
    build: () => {
      const s = createEmptyCustomBoard(12);
      s.grid[0][6] = { color: "b", type: "k" };
      s.grid[0][2] = { color: "b", type: "q" };
      s.grid[0][4] = { color: "b", type: "q" };
      s.grid[0][7] = { color: "b", type: "q" };
      s.grid[0][9] = { color: "b", type: "q" };

      s.grid[11][6] = { color: "w", type: "k" };
      for (let c = 0; c < 12; c++) {
        s.grid[10][c] = { color: "w", type: "n" };
      }
      for (const c of [2, 4, 7, 9]) {
        s.grid[11][c] = { color: "w", type: "n" };
      }
      return s;
    },
  },
  {
    id: "16x16-war",
    title: "16×16 Giant Army War",
    subtitle: "16×16 • Double Royal Armies",
    size: 16,
    build: () => {
      const s = createEmptyCustomBoard(16);
      const back: PieceType[] = [
        "r", "n", "b", "r", "n", "b", "q", "k", "q", "b", "n", "r", "b", "n", "r", "q",
      ];
      for (let c = 0; c < 16; c++) {
        s.grid[0][c] = { color: "b", type: back[c] };
        s.grid[1][c] = { color: "b", type: "p" };
        s.grid[14][c] = { color: "w", type: "p" };
        s.grid[15][c] = { color: "w", type: back[c] };
      }
      return s;
    },
  },
  {
    id: "10x10-fairy-grand",
    title: "10×10 Fairy Royal Clash",
    subtitle: "10×10 • Amazon, Archbishop & Chancellor",
    size: 10,
    build: () => {
      const s = createEmptyCustomBoard(10);
      s.promotionPiece = "a";
      const back: PieceType[] = ["r", "n", "h", "b", "q", "k", "a", "c", "n", "r"];
      for (let c = 0; c < 10; c++) {
        s.grid[0][c] = { color: "b", type: back[c]! };
        s.grid[1][c] = { color: "b", type: "p" };
        s.grid[8][c] = { color: "w", type: "p" };
        s.grid[9][c] = { color: "w", type: back[c]! };
      }
      return s;
    },
  },
  {
    id: "8x8-fairy-clash",
    title: "8×8 Amazon & Chancellor Clash",
    subtitle: "8×8 • Fairy Royal Back Rank",
    size: 8,
    build: () => {
      const s = createEmptyCustomBoard(8);
      s.promotionPiece = "a";
      const back: PieceType[] = ["c", "h", "b", "a", "k", "b", "h", "c"];
      for (let c = 0; c < 8; c++) {
        s.grid[0][c] = { color: "b", type: back[c]! };
        s.grid[1][c] = { color: "b", type: "p" };
        s.grid[6][c] = { color: "w", type: "p" };
        s.grid[7][c] = { color: "w", type: back[c]! };
      }
      return s;
    },
  },
  {
    id: "64x64-4q-256p",
    title: "64×64: 4 Queens vs 256 Pawns",
    subtitle: "64×64 • 4,096 Squares Canvas Arena",
    size: 64,
    build: () =>
      buildArmyScenario({
        size: 64,
        whiteType: "q",
        whiteCount: 4,
        blackType: "p",
        blackCount: 256,
        includeKings: true,
      }),
  },
  {
    id: "256x256-mega",
    title: "256×256: 8 Queens vs 256 Pawns",
    subtitle: "256×256 • 65,536 Squares Ultra Arena",
    size: 256,
    build: () =>
      buildArmyScenario({
        size: 256,
        whiteType: "q",
        whiteCount: 8,
        blackType: "p",
        blackCount: 256,
        includeKings: false,
      }),
  },
];
