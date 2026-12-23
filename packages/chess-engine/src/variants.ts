import { makeSquare, parseSquare, parseUci } from "chessops/util";
import { parseFen, makeFen } from "chessops/fen";
import { makeSan } from "chessops/san";
import { chessgroundDests } from "chessops/compat";
import {
  Atomic,
  Antichess,
  Chess as StandardOps,
  Crazyhouse,
  Horde,
  KingOfTheHill,
  RacingKings,
  ThreeCheck,
  type Position,
} from "chessops/variant";
import {
  computeGamePhase,
  detectCheckmatePatternFromFen,
  detectChessEndgame,
  detectChessOpening,
  detectTacticsFromFen,
} from "./openings.js";
import type {
  Chess7DropRole,
  Chess7GameState,
  Chess7MoveRecord,
  Chess7Pockets,
  ChessVariant,
} from "./types.js";

const STANDARD_START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

const DROP_LETTER: Record<Chess7DropRole, string> = {
  pawn: "P",
  knight: "N",
  bishop: "B",
  rook: "R",
  queen: "Q",
};
export const DROP_ROLES = Object.keys(DROP_LETTER) as Chess7DropRole[];

const ROLE_CHAR = {
  pawn: "p",
  knight: "n",
  bishop: "b",
  rook: "r",
  queen: "q",
  king: "k",
} as const;

const VARIANT_WIN_REASON: Partial<Record<ChessVariant, string>> = {
  kingofthehill: "King reached the hill",
  threecheck: "Three checks delivered",
  atomic: "King exploded",
  antichess: "Lost all pieces or ran out of moves",
  horde: "Horde destroyed",
  racingkings: "King won the race",
};

function createOpsPosition(variant: ChessVariant, fen?: string): Position {
  if (!fen) {
    switch (variant) {
      case "crazyhouse":
        return Crazyhouse.default();
      case "kingofthehill":
        return KingOfTheHill.default();
      case "threecheck":
        return ThreeCheck.default();
      case "atomic":
        return Atomic.default();
      case "antichess":
        return Antichess.default();
      case "horde":
        return Horde.default();
      case "racingkings":
        return RacingKings.default();
      case "chess960":
      case "standard":
      default:
        return StandardOps.default();
    }
  }
  const setup = parseFen(fen).unwrap();
  switch (variant) {
    case "crazyhouse":
      return Crazyhouse.fromSetup(setup).unwrap();
    case "kingofthehill":
      return KingOfTheHill.fromSetup(setup).unwrap();
    case "threecheck":
      return ThreeCheck.fromSetup(setup).unwrap();
    case "atomic":
      return Atomic.fromSetup(setup).unwrap();
    case "antichess":
      return Antichess.fromSetup(setup).unwrap();
    case "horde":
      return Horde.fromSetup(setup).unwrap();
    case "racingkings":
      return RacingKings.fromSetup(setup).unwrap();
    case "chess960":
    case "standard":
    default:
      return StandardOps.fromSetup(setup).unwrap();
  }
}

/**
 * Generates a valid random Chess960 (Fischer Random) starting FEN using Scharnagl's 960 numbering.
 */
export function generateChess960Fen(seed?: number): string {
  const n = seed !== undefined ? ((seed % 960) + 960) % 960 : Math.floor(Math.random() * 960);
  const back: Array<string | null> = Array(8).fill(null);

  const n2 = Math.floor(n / 4);
  const b1 = n % 4;
  back[b1 * 2 + 1] = "b";

  const n3 = Math.floor(n2 / 4);
  const b2 = n2 % 4;
  back[b2 * 2] = "b";

  const n4 = Math.floor(n3 / 6);
  const qIdx = n3 % 6;
  let emptyCount = 0;
  for (let i = 0; i < 8; i++) {
    if (!back[i]) {
      if (emptyCount === qIdx) {
        back[i] = "q";
        break;
      }
      emptyCount += 1;
    }
  }

  const knightTable: Array<[number, number]> = [
    [0, 1], [0, 2], [0, 3], [0, 4],
    [1, 2], [1, 3], [1, 4],
    [2, 3], [2, 4], [3, 4],
  ];
  const [k1, k2] = knightTable[n4 % 10];
  let idx = 0;
  for (let i = 0; i < 8; i++) {
    if (!back[i]) {
      if (idx === k1 || idx === k2) back[i] = "n";
      idx += 1;
    }
  }

  const remaining = ["r", "k", "r"];
  let rIdx = 0;
  for (let i = 0; i < 8; i++) {
    if (!back[i]) {
      back[i] = remaining[rIdx++];
    }
  }

  const blackRank = back.join("");
  const whiteRank = blackRank.toUpperCase();
  return `${blackRank}/pppppppp/8/8/8/8/PPPPPPPP/${whiteRank} w KQkq - 0 1`;
}

export function getInitialFenForVariant(variant: ChessVariant): string {
  if (variant === "chess960") return generateChess960Fen();
  return makeFen(createOpsPosition(variant).toSetup());
}

export function getLegalDestsMap(variant: ChessVariant, fen: string): Map<string, string[]> {
  try {
    const pos = createOpsPosition(variant, fen);
    const dests = chessgroundDests(pos);
    const out = new Map<string, string[]>();
    for (const [k, v] of dests.entries()) {
      out.set(k, Array.from(v));
    }
    return out;
  } catch {
    return new Map();
  }
}

/** Returns true when `fen` is a playable starting position (legal and not already over). */
export function isPlayableFen(variant: ChessVariant, fen: string): boolean {
  try {
    const pos = createOpsPosition(variant, fen);
    return !pos.isEnd();
  } catch {
    return false;
  }
}

/** Crazyhouse reserve pieces for both sides. Null for variants without drops. */
export function getPockets(variant: ChessVariant, fen: string): Chess7Pockets | null {
  if (variant !== "crazyhouse") return null;
  try {
    const pos = createOpsPosition(variant, fen);
    const side = (c: "white" | "black") =>
      Object.fromEntries(DROP_ROLES.map((r) => [r, pos.pockets?.[c][r] ?? 0])) as Record<
        Chess7DropRole,
        number
      >;
    return { white: side("white"), black: side("black") };
  } catch {
    return null;
  }
}

/** Squares where the side to move may drop `role` (Crazyhouse only). */
export function getDropDests(variant: ChessVariant, fen: string, role: Chess7DropRole): string[] {
  if (variant !== "crazyhouse") return [];
  try {
    const pos = createOpsPosition(variant, fen);
    if (!pos.pockets || pos.pockets[pos.turn][role] <= 0) return [];
    const out: string[] = [];
    for (let to = 0; to < 64; to++) if (pos.isLegal({ role, to })) out.push(makeSquare(to));
    return out;
  } catch {
    return [];
  }
}

export interface LegalMoveInfo {
  from: string;
  to: string;
  promotion?: "q";
  piece: "p" | "n" | "b" | "r" | "q" | "k";
  san: string;
  isCapture: boolean;
}

/**
 * Lichess and some engines write castling as "king takes rook" (e1h1). chess.js only accepts the
 * two-square form (e1g1), so convert it when the piece really is a king on its home square.
 */
export function toStandardCastlingUci(fen: string, uci: string): string {
  const fixed = { e1h1: "e1g1", e1a1: "e1c1", e8h8: "e8g8", e8a8: "e8c8" }[uci];
  if (!fixed) return uci;
  const pieces = parseFenPieces(fen);
  const king = pieces.get(uci.slice(0, 2));
  const rook = pieces.get(uci.slice(2, 4));
  return king?.type === "k" && rook?.type === "r" && rook.color === king.color ? fixed : uci;
}

/** Every legal board move with its SAN (promotions are listed as queen only). */
export function listLegalMoves(variant: ChessVariant, fen: string): LegalMoveInfo[] {
  let pos: Position;
  try {
    pos = createOpsPosition(variant, fen);
  } catch {
    return [];
  }
  const out: LegalMoveInfo[] = [];
  for (const [from, squares] of pos.allDests()) {
    const role = pos.board.get(from)?.role;
    if (!role) continue;
    for (const to of squares) {
      const promotes = role === "pawn" && (to < 8 || to >= 56);
      const san = makeSan(pos, { from, to, promotion: promotes ? "queen" : undefined });
      out.push({
        from: makeSquare(from),
        to: makeSquare(to),
        promotion: promotes ? "q" : undefined,
        piece: ROLE_CHAR[role],
        san,
        isCapture: san.includes("x"),
      });
    }
  }
  return out;
}

/** False when `color` could never win from this position (used to score timeouts as draws). */
export function hasWinningMaterial(variant: ChessVariant, fen: string, color: "w" | "b"): boolean {
  try {
    return !createOpsPosition(variant, fen).hasInsufficientMaterial(color === "w" ? "white" : "black");
  } catch {
    return true;
  }
}

/**
 * Variant-agnostic piece placement from any FEN, including Crazyhouse pockets, promoted-piece
 * markers and kingless positions that chess.js refuses to load.
 */
export function parseFenPieces(
  fen: string
): Map<string, { color: "w" | "b"; type: "p" | "n" | "b" | "r" | "q" | "k" }> {
  const out = new Map<string, { color: "w" | "b"; type: "p" | "n" | "b" | "r" | "q" | "k" }>();
  const placement = (fen.split(" ")[0] ?? "").split("[")[0]!;
  placement
    .split("/")
    .slice(0, 8)
    .forEach((row, r) => {
      let file = 0;
      for (const ch of row) {
        if (/\d/.test(ch)) file += Number(ch);
        else if (/[pnbrqk]/i.test(ch)) {
          out.set(`${String.fromCharCode(97 + file)}${8 - r}`, {
            color: ch === ch.toUpperCase() ? "w" : "b",
            type: ch.toLowerCase() as "p" | "n" | "b" | "r" | "q" | "k",
          });
          file += 1;
        }
      }
    });
  return out;
}

function makeMovetext(moves: Array<{ moveNumber: number; color: "w" | "b"; san: string }>): string {
  return moves
    .map((m, idx) =>
      m.color === "w" ? `${m.moveNumber}. ${m.san}` : idx === 0 ? `${m.moveNumber}... ${m.san}` : m.san
    )
    .join(" ");
}

/** PGN that other tools can replay: adds the FEN header when the game had a custom start. */
export function buildGamePgn(
  state: Pick<
    Chess7GameState,
    "whiteName" | "blackName" | "result" | "initialFen" | "variant" | "moves"
  >
): string {
  const clean = (v: string) => v.replace(/["\\\r\n]/g, " ").trim();
  const headers = [
    `[Event "Chess7 Game"]`,
    `[Site "Chess7"]`,
    `[White "${clean(state.whiteName)}"]`,
    `[Black "${clean(state.blackName)}"]`,
    `[Result "${state.result}"]`,
  ];
  if (state.variant !== "standard") headers.push(`[Variant "${state.variant}"]`);
  if (state.initialFen !== STANDARD_START_FEN) {
    headers.push(`[SetUp "1"]`, `[FEN "${state.initialFen}"]`);
  }
  return `${headers.join("\n")}\n\n${`${makeMovetext(state.moves)} ${state.result}`.trim()}`;
}

function initialClocks(baseSeconds: number, isArmageddon: boolean) {
  return {
    whiteTimeMs: baseSeconds * 1000,
    blackTimeMs: (isArmageddon ? Math.max(Math.min(60, baseSeconds), baseSeconds - 60) : baseSeconds) * 1000,
  };
}

export function createInitialGameState(params: {
  id: string;
  variant?: ChessVariant;
  whiteName: string;
  blackName: string;
  whiteRating?: number;
  blackRating?: number;
  baseSeconds?: number;
  incrementSeconds?: number;
  isArmageddon?: boolean;
  liveAnalysisEnabled?: boolean;
  allowTakeback?: boolean;
  initialFen?: string;
}): Chess7GameState {
  const variant = params.variant ?? "standard";
  const baseSeconds = params.baseSeconds ?? 600;
  const incrementSeconds = params.incrementSeconds ?? 0;
  const isArmageddon = Boolean(params.isArmageddon);
  const initialFen = params.initialFen ?? getInitialFenForVariant(variant);
  const { whiteTimeMs, blackTimeMs } = initialClocks(baseSeconds, isArmageddon);

  return {
    id: params.id,
    variant,
    whiteName: params.whiteName,
    blackName: params.blackName,
    whiteRating: params.whiteRating,
    blackRating: params.blackRating,
    initialFen,
    fen: initialFen,
    pgn: "",
    turn: initialFen.split(" ")[1] === "b" ? "b" : "w",
    inCheck: false,
    isCheckmate: false,
    isDraw: false,
    status: "LIVE",
    result: "*",
    resultReason: null,
    baseSeconds,
    incrementSeconds,
    isArmageddon,
    liveAnalysisEnabled: Boolean(params.liveAnalysisEnabled),
    allowTakeback: Boolean(params.allowTakeback),
    whiteTimeMs,
    blackTimeMs,
    openingEco: null,
    openingName: null,
    endgameName: null,
    checkmatePattern: null,
    gamePhase: "OPENING",
    moves: [],
  };
}

export function applyVariantMove(
  prev: Chess7GameState,
  input: {
    from: string;
    to: string;
    promotion?: "q" | "r" | "b" | "n";
    /** Crazyhouse: drop this reserve piece on `to` (`from` is ignored). */
    drop?: Chess7DropRole;
    elapsedMs?: number;
  }
): Chess7GameState | null {
  if (prev.status === "COMPLETED" || prev.status === "ABORTED") return null;

  let pos: Position;
  try {
    pos = createOpsPosition(prev.variant, prev.fen);
  } catch {
    return null;
  }

  if (input.drop && (prev.variant !== "crazyhouse" || !DROP_LETTER[input.drop])) return null;
  // Clients may send a promotion piece with any move; keep it only for real pawn promotions.
  const fromSq = input.drop ? undefined : parseSquare(input.from);
  const promotes =
    fromSq !== undefined && pos.board.get(fromSq)?.role === "pawn" && /[18]$/.test(input.to);
  const promotion = promotes ? input.promotion : undefined;
  const uciStr = input.drop
    ? `${DROP_LETTER[input.drop]}@${input.to}`
    : `${input.from}${input.to}${promotion ?? ""}`;
  const move = parseUci(uciStr);
  if (!move) return null;

  if (!pos.isLegal(move)) return null;

  const moverColor = pos.turn === "white" ? "w" : "b";
  const san = makeSan(pos, move);
  const pieceChar = ROLE_CHAR["from" in move ? pos.board.get(move.from)?.role ?? "pawn" : move.role];

  pos.play(move);
  const fenAfter = makeFen(pos.toSetup());

  const ply = prev.moves.length + 1;
  const startsWithBlack = prev.initialFen.split(" ")[1] === "b";
  const moveNumber = Math.floor((ply - 1 + (startsWithBlack ? 1 : 0)) / 2) + 1;
  const isCheck = pos.isCheck();
  const isEnd = pos.isEnd();
  const outcome = pos.outcome();

  const elapsed = Math.max(0, input.elapsedMs ?? 0);
  const incMs = prev.incrementSeconds * 1000;
  let whiteTimeMs = prev.whiteTimeMs;
  let blackTimeMs = prev.blackTimeMs;
  if (moverColor === "w") {
    const rem = whiteTimeMs - elapsed;
    whiteTimeMs = rem <= 0 ? 0 : isEnd ? rem : rem + incMs;
  } else {
    const rem = blackTimeMs - elapsed;
    blackTimeMs = rem <= 0 ? 0 : isEnd ? rem : rem + incMs;
  }

  const isCheckmate = Boolean(outcome?.winner && pos.isCheckmate());
  const checkmatePattern =
    prev.variant === "standard" && isCheckmate
      ? detectCheckmatePatternFromFen(fenAfter, moverColor, pieceChar, input.to, ply)
      : null;
  const tactics =
    prev.variant === "standard"
      ? detectTacticsFromFen(fenAfter, moverColor, pieceChar, input.to)
      : [];

  const moveRecord: Chess7MoveRecord = {
    ply,
    moveNumber,
    color: moverColor,
    from: input.drop ? input.to : input.from,
    to: input.to,
    uci: uciStr,
    san,
    promotion,
    fenAfter,
    whiteTimeMs,
    blackTimeMs,
    timeSpentMs: elapsed,
    isCheck,
    isCheckmate,
    tactics,
    checkmatePattern,
  };

  const nextMoves = [...prev.moves, moveRecord];
  const opening = prev.variant === "standard" ? detectChessOpening(nextMoves) : null;
  const gamePhase = computeGamePhase(fenAfter, ply);
  const endgameName =
    prev.variant === "standard" && gamePhase === "ENDGAME" ? detectChessEndgame(fenAfter) : null;

  let status: Chess7GameState["status"] = "LIVE";
  let result: Chess7GameState["result"] = "*";
  let resultReason: string | null = null;
  let isDraw = false;

  if (isEnd && outcome) {
    status = "COMPLETED";
    if (outcome.winner === "white") {
      result = "1-0";
      resultReason = isCheckmate
        ? checkmatePattern
          ? `Checkmate (${checkmatePattern})`
          : "Checkmate"
        : VARIANT_WIN_REASON[prev.variant] ?? "Variant victory";
    } else if (outcome.winner === "black") {
      result = "0-1";
      resultReason = isCheckmate
        ? checkmatePattern
          ? `Checkmate (${checkmatePattern})`
          : "Checkmate"
        : VARIANT_WIN_REASON[prev.variant] ?? "Variant victory";
    } else {
      isDraw = true;
      result = prev.isArmageddon ? "0-1" : "1/2-1/2";
      resultReason = prev.isArmageddon
        ? "Draw in Armageddon (Black wins)"
        : pos.isStalemate()
          ? "Stalemate"
          : pos.isInsufficientMaterial()
            ? "Insufficient Material"
            : "Draw";
    }
  } else {
    // Position identity ignores the move counters but keeps pockets, castling, en passant and
    // remaining checks, so repetition is counted correctly in every variant.
    const posKey = (f: string) => f.split(" ").slice(0, -2).join(" ");
    const targetKey = posKey(fenAfter);
    const occurrences =
      (posKey(prev.initialFen) === targetKey ? 1 : 0) +
      prev.moves.reduce((acc, m) => acc + (posKey(m.fenAfter) === targetKey ? 1 : 0), 0) +
      1;

    const drawReason =
      occurrences >= 3 ? "Threefold Repetition" : pos.halfmoves >= 100 ? "Fifty-Move Rule" : null;
    if (drawReason) {
      status = "COMPLETED";
      isDraw = true;
      result = prev.isArmageddon ? "0-1" : "1/2-1/2";
      resultReason = prev.isArmageddon ? `${drawReason} (Black wins Armageddon)` : drawReason;
    }
  }

  const pgn = makeMovetext(nextMoves);

  return {
    ...prev,
    fen: fenAfter,
    pgn,
    turn: pos.turn === "white" ? "w" : "b",
    inCheck: isCheck,
    isCheckmate,
    isDraw,
    status,
    result,
    resultReason,
    whiteTimeMs,
    blackTimeMs,
    openingEco: opening?.eco ?? prev.openingEco ?? null,
    openingName: opening?.name ?? prev.openingName ?? null,
    endgameName,
    checkmatePattern: checkmatePattern ?? prev.checkmatePattern ?? null,
    gamePhase,
    moves: nextMoves,
  };
}

export function undoLastMove(prev: Chess7GameState): Chess7GameState | null {
  if (prev.moves.length === 0) return null;
  const nextMoves = prev.moves.slice(0, -1);
  if (nextMoves.length === 0) {
    const startTurn = prev.initialFen.split(" ")[1] === "b" ? "b" : "w";
    return {
      ...prev,
      fen: prev.initialFen,
      pgn: "",
      turn: startTurn,
      inCheck: false,
      isCheckmate: false,
      isDraw: false,
      status: "LIVE",
      result: "*",
      resultReason: null,
      ...initialClocks(prev.baseSeconds, Boolean(prev.isArmageddon)),
      openingEco: null,
      openingName: null,
      endgameName: null,
      checkmatePattern: null,
      moves: [],
    };
  }
  const last = nextMoves[nextMoves.length - 1];
  const pgn = makeMovetext(nextMoves);
  return {
    ...prev,
    fen: last.fenAfter,
    pgn,
    turn: last.color === "w" ? "b" : "w",
    inCheck: last.isCheck,
    isCheckmate: false,
    isDraw: false,
    status: "LIVE",
    result: "*",
    resultReason: null,
    whiteTimeMs: last.whiteTimeMs,
    blackTimeMs: last.blackTimeMs,
    checkmatePattern: null,
    moves: nextMoves,
  };
}
