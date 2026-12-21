import { Chess as ChessJs } from "chess.js";
import { parseUci } from "chessops/util";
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
import type { Chess7GameState, Chess7MoveRecord, ChessVariant } from "./types.js";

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
  const whiteTimeMs = baseSeconds * 1000;
  const blackTimeMs = isArmageddon
    ? Math.max(60, baseSeconds - 60) * 1000
    : baseSeconds * 1000;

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
    elapsedMs?: number;
  }
): Chess7GameState | null {
  if (prev.status === "COMPLETED" || prev.status === "ABORTED") return null;

  const uciStr = `${input.from}${input.to}${input.promotion ?? ""}`;
  const move = parseUci(uciStr);
  if (!move) return null;

  let pos: Position;
  try {
    pos = createOpsPosition(prev.variant, prev.fen);
  } catch {
    return null;
  }

  if (!pos.isLegal(move)) return null;

  const moverColor = pos.turn === "white" ? "w" : "b";
  const san = makeSan(pos, move);
  const pieceAtFrom = "from" in move ? pos.board.get(move.from)?.role ?? "pawn" : "pawn";
  const pieceCharMap: Record<string, string> = {
    pawn: "p",
    knight: "n",
    bishop: "b",
    rook: "r",
    queen: "q",
    king: "k",
  };
  const pieceChar = pieceCharMap[pieceAtFrom] ?? "p";

  pos.play(move);
  const fenAfter = makeFen(pos.toSetup());

  const ply = prev.moves.length + 1;
  const moveNumber = Math.ceil(ply / 2);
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
    from: input.from,
    to: input.to,
    uci: uciStr,
    san,
    promotion: input.promotion,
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
        : `${prev.variant} victory`;
    } else if (outcome.winner === "black") {
      result = "0-1";
      resultReason = isCheckmate
        ? checkmatePattern
          ? `Checkmate (${checkmatePattern})`
          : "Checkmate"
        : `${prev.variant} victory`;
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
  } else if (prev.variant === "standard") {
    const posKey = (f: string) => f.split(" ").slice(0, 4).join(" ");
    const targetKey = posKey(fenAfter);
    const occurrences =
      (posKey(prev.initialFen) === targetKey ? 1 : 0) +
      prev.moves.reduce((acc, m) => acc + (posKey(m.fenAfter) === targetKey ? 1 : 0), 0) +
      1;
    const halfmoveClock = Number(fenAfter.split(" ")[4] ?? 0);

    if (occurrences >= 3) {
      status = "COMPLETED";
      isDraw = true;
      result = prev.isArmageddon ? "0-1" : "1/2-1/2";
      resultReason = "Threefold Repetition";
    } else if (halfmoveClock >= 100) {
      status = "COMPLETED";
      isDraw = true;
      result = prev.isArmageddon ? "0-1" : "1/2-1/2";
      resultReason = "Fifty-Move Rule";
    }
  }

  const pgn = nextMoves
    .map((m, idx) => (idx % 2 === 0 ? `${m.moveNumber}. ${m.san}` : m.san))
    .join(" ");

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
      moves: [],
    };
  }
  const last = nextMoves[nextMoves.length - 1];
  const pgn = nextMoves
    .map((m, idx) => (idx % 2 === 0 ? `${m.moveNumber}. ${m.san}` : m.san))
    .join(" ");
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
    moves: nextMoves,
  };
}
