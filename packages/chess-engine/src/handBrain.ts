import { Chess, type PieceSymbol } from "chess.js";

export type HandBrainPieceType = "p" | "n" | "b" | "r" | "q" | "k";
export type HandBrainSeatKey = "wBrain" | "wHand" | "bBrain" | "bHand";
export type HandBrainPhase = "BRAIN" | "HAND";

export const HAND_BRAIN_PIECE_LABELS: Record<HandBrainPieceType, string> = {
  p: "Pawn",
  n: "Knight",
  b: "Bishop",
  r: "Rook",
  q: "Queen",
  k: "King",
};

/**
 * Returns all piece types ("p" | "n" | "b" | "r" | "q" | "k") that have at least one
 * legal move in the given standard-chess FEN.
 * Castling counts under "k" (King).
 */
export function getAvailableHandBrainPieceTypes(fen: string): HandBrainPieceType[] {
  const chess = new Chess(fen);
  const moves = chess.moves({ verbose: true });
  const seen = new Set<HandBrainPieceType>();
  for (const mv of moves) {
    seen.add(mv.piece as HandBrainPieceType);
  }
  const order: HandBrainPieceType[] = ["p", "n", "b", "r", "q", "k"];
  return order.filter((p) => seen.has(p));
}

/**
 * Returns a Chessground/MobileBoard-compatible legal destinations map filtered
 * strictly to moves of `pieceType` (e.g. only Knight moves when Brain picked "n").
 */
export function getFilteredLegalDestsForPieceType(
  fen: string,
  pieceType: HandBrainPieceType
): Map<string, string[]> {
  const chess = new Chess(fen);
  const moves = chess.moves({ verbose: true });
  const dests = new Map<string, string[]>();
  for (const mv of moves) {
    if (mv.piece !== (pieceType as PieceSymbol)) continue;
    const arr = dests.get(mv.from) ?? [];
    if (!arr.includes(mv.to)) arr.push(mv.to);
    dests.set(mv.from, arr);
  }
  return dests;
}

/**
 * Returns all origin squares on the board that have at least one legal move
 * for `pieceType` (used to highlight matching pieces for the Hand).
 */
export function getHighlightedSquaresForPieceType(
  fen: string,
  pieceType: HandBrainPieceType
): string[] {
  return Array.from(getFilteredLegalDestsForPieceType(fen, pieceType).keys());
}
