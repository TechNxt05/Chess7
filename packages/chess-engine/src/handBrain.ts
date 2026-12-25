import { getLegalDestsMap, listLegalMoves, parseFenPieces } from "./variants.js";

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

export const ROLE_SWITCH_MIN = 1;
export const ROLE_SWITCH_MAX = 50;
export const ROLE_SWITCH_DEFAULT = 5;

/**
 * Role Switch version: a team's Brain and Hand trade places every `w` / `b` moves made by that team.
 * "same" keeps both numbers equal; with "perTeam" each team sets its own.
 */
export interface HandBrainRoleSwitch {
  mode: "same" | "perTeam";
  w: number;
  b: number;
}

/** How many more moves `color` makes before its roles trade, or null when roles are fixed. */
export function movesUntilRoleSwitch(
  roleSwitch: HandBrainRoleSwitch | null | undefined,
  color: "w" | "b",
  moves: ReadonlyArray<{ color: "w" | "b" }>
): number | null {
  if (!roleSwitch) return null;
  const every = roleSwitch[color];
  return every - (moves.filter((m) => m.color === color).length % every);
}

/** A player sets their own team's number, both when it is shared, or that of a team with no people in it. */
export function canSetRoleSwitch(
  roleSwitch: HandBrainRoleSwitch | null | undefined,
  seats: Record<HandBrainSeatKey, { isBot: boolean } | null>,
  mySeat: HandBrainSeatKey | null,
  color: "w" | "b"
): boolean {
  if (!roleSwitch || !mySeat) return false;
  if (roleSwitch.mode === "same" || mySeat[0] === color) return true;
  return [seats[`${color}Brain`], seats[`${color}Hand`]].every((p) => !p || p.isBot);
}

/**
 * Returns all piece types ("p" | "n" | "b" | "r" | "q" | "k") that have at least one
 * legal move. Castling (including Chess960 castling) counts under "k" (King).
 */
export function getAvailableHandBrainPieceTypes(fen: string): HandBrainPieceType[] {
  const seen = new Set(listLegalMoves("chess960", fen).map((m) => m.piece));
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
  const pieces = parseFenPieces(fen);
  const out = new Map<string, string[]>();
  for (const [from, tos] of getLegalDestsMap("chess960", fen)) {
    if (tos.length > 0 && pieces.get(from)?.type === pieceType) out.set(from, tos);
  }
  return out;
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
