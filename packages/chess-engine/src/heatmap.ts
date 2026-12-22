import { Chess } from "chessops/chess";
import { parseFen } from "chessops/fen";
import { SquareSet } from "chessops/squareSet";
import {
  bishopAttacks,
  kingAttacks,
  knightAttacks,
  pawnAttacks,
  queenAttacks,
  rookAttacks,
} from "chessops/attacks";
import { makeSquare, type Square } from "chessops";

export interface SquareControlInfo {
  square: string;
  whiteAttackers: number;
  blackAttackers: number;
  netControl: number;
  occupiedColor: "w" | "b" | null;
  isHanging: boolean;
}

export function computeBoardControlHeatmap(fen: string): SquareControlInfo[] {
  const setup = parseFen(fen).unwrap();
  const pos = Chess.fromSetup(setup).unwrap();
  const occupied = pos.board.occupied;

  const whiteCounts = new Array<number>(64).fill(0);
  const blackCounts = new Array<number>(64).fill(0);

  for (let sq = 0; sq < 64; sq++) {
    const piece = pos.board.get(sq as Square);
    if (!piece) continue;
    let attacks = SquareSet.empty();
    switch (piece.role) {
      case "pawn":
        attacks = pawnAttacks(piece.color, sq as Square);
        break;
      case "knight":
        attacks = knightAttacks(sq as Square);
        break;
      case "bishop":
        attacks = bishopAttacks(sq as Square, occupied);
        break;
      case "rook":
        attacks = rookAttacks(sq as Square, occupied);
        break;
      case "queen":
        attacks = queenAttacks(sq as Square, occupied);
        break;
      case "king":
        attacks = kingAttacks(sq as Square);
        break;
    }

    for (const target of attacks) {
      if (piece.color === "white") whiteCounts[target]++;
      else blackCounts[target]++;
    }
  }

  const out: SquareControlInfo[] = [];
  for (let sq = 0; sq < 64; sq++) {
    const piece = pos.board.get(sq as Square);
    const w = whiteCounts[sq];
    const b = blackCounts[sq];
    const occupiedColor = piece ? (piece.color === "white" ? "w" : "b") : null;
    const isHanging =
      piece !== undefined &&
      piece.role !== "king" &&
      ((occupiedColor === "w" && b > w) || (occupiedColor === "b" && w > b));

    out.push({
      square: makeSquare(sq),
      whiteAttackers: w,
      blackAttackers: b,
      netControl: w - b,
      occupiedColor,
      isHanging,
    });
  }
  return out;
}
