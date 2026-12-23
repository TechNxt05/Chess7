import crypto from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { Server } from "socket.io";
import {
  applyVariantMove,
  createInitialGameState,
  getAvailableHandBrainPieceTypes,
  getFilteredLegalDestsForPieceType,
  getHighlightedSquaresForPieceType,
  getInitialFenForVariant,
  hasWinningMaterial,
  listLegalMoves,
  type Chess7MoveRecord,
  type HandBrainPhase,
  type HandBrainPieceType,
  type HandBrainSeatKey,
} from "@chess7/chess-engine";
import { str } from "../lib/http.js";
import {
  newTeamCode,
  registerTeamGame,
  type ChatMessage,
  type QueuePlayer,
  type SeatAction,
  type TeamSeatPlayer,
} from "../team/lobby.js";

export type HandBrainSeatPlayer = TeamSeatPlayer;

export interface HandBrainMoveItem {
  ply: number;
  color: "w" | "b";
  brainPiece: HandBrainPieceType | "auto";
  san: string;
  from: string;
  to: string;
  fenAfter: string;
}

export interface HandBrainRoomState {
  id: string;
  inviteCode: string;
  variant: "standard" | "chess960";
  status: "WAITING" | "LIVE" | "COMPLETED";
  initialFen: string;
  fen: string;
  pgn: string;
  turn: "w" | "b";
  phase: HandBrainPhase;
  selectedPieceType: HandBrainPieceType | null;
  availablePieceTypes: HandBrainPieceType[];
  highlightedSquares: string[];
  baseSeconds: number;
  incrementSeconds: number;
  lowTimeAutoHand: boolean;
  whiteTimeMs: number;
  blackTimeMs: number;
  lastTickAt: number;
  seats: Record<HandBrainSeatKey, HandBrainSeatPlayer | null>;
  moves: HandBrainMoveItem[];
  result: "1-0" | "0-1" | "1/2-1/2" | "*";
  resultReason: string | null;
  chat: ChatMessage[];
}

const SEATS: readonly HandBrainSeatKey[] = ["wBrain", "wHand", "bBrain", "bHand"];
/** Below this the Hand may play any piece without waiting for the Brain. */
const LOW_TIME_MS = 10_000;

const activeMs = (room: HandBrainRoomState) => (room.turn === "w" ? room.whiteTimeMs : room.blackTimeMs);
const isLowTime = (room: HandBrainRoomState) => room.lowTimeAutoHand && activeMs(room) <= LOW_TIME_MS;

function freshGame(variant: "standard" | "chess960", baseSeconds: number) {
  const fen = getInitialFenForVariant(variant);
  return {
    initialFen: fen,
    fen,
    pgn: "",
    turn: "w" as const,
    phase: "BRAIN" as HandBrainPhase,
    selectedPieceType: null,
    availablePieceTypes: getAvailableHandBrainPieceTypes(fen),
    highlightedSquares: [] as string[],
    whiteTimeMs: baseSeconds * 1000,
    blackTimeMs: baseSeconds * 1000,
    lastTickAt: Date.now(),
    moves: [] as HandBrainMoveItem[],
    result: "*" as const,
    resultReason: null,
  };
}

export function createHandBrainRoom(opts?: {
  baseSeconds?: number;
  incrementSeconds?: number;
  lowTimeAutoHand?: boolean;
  variant?: "standard" | "chess960";
}): HandBrainRoomState {
  const baseSeconds = opts?.baseSeconds ?? 300;
  const variant = opts?.variant ?? "standard";
  return {
    id: `hb_${crypto.randomUUID().slice(0, 10)}`,
    inviteCode: newTeamCode(),
    variant,
    status: "WAITING",
    baseSeconds,
    incrementSeconds: opts?.incrementSeconds ?? 3,
    lowTimeAutoHand: opts?.lowTimeAutoHand ?? true,
    seats: { wBrain: null, wHand: null, bBrain: null, bHand: null },
    chat: [],
    ...freshGame(variant, baseSeconds),
  };
}

/** Charges the running clock, flags it at zero, and frees the Hand once time is short. */
export function chargeHandBrainClock(room: HandBrainRoomState, now = Date.now()): void {
  if (room.status !== "LIVE") return;
  const left = Math.max(0, activeMs(room) - Math.max(0, now - room.lastTickAt));
  room.lastTickAt = now;
  if (room.turn === "w") room.whiteTimeMs = left;
  else room.blackTimeMs = left;

  if (left === 0) {
    const winner = room.turn === "w" ? "b" : "w";
    const canWin = hasWinningMaterial(room.variant, room.fen, winner);
    const loserName = room.turn === "w" ? "White" : "Black";
    room.status = "COMPLETED";
    room.result = !canWin ? "1/2-1/2" : winner === "w" ? "1-0" : "0-1";
    room.resultReason = canWin
      ? `${loserName} ran out of time`
      : `${loserName} ran out of time, but there is not enough material to win`;
  } else if (room.phase === "BRAIN" && isLowTime(room)) {
    room.phase = "HAND";
    room.selectedPieceType = null;
    room.highlightedSquares = [];
  }
}

export function applyBrainPick(
  room: HandBrainRoomState,
  playerId: string,
  pieceType: HandBrainPieceType
): { ok: true } | { ok: false; error: string } {
  if (room.status !== "LIVE") return { ok: false, error: "Game is not live." };
  if (room.phase !== "BRAIN") return { ok: false, error: "Not in Brain selection phase." };
  if (room.seats[room.turn === "w" ? "wBrain" : "bBrain"]?.playerId !== playerId) {
    return { ok: false, error: "Only the active team's Brain can pick a piece." };
  }
  if (!room.availablePieceTypes.includes(pieceType)) {
    return { ok: false, error: "That piece has no legal moves." };
  }
  room.selectedPieceType = pieceType;
  room.phase = "HAND";
  room.highlightedSquares = getHighlightedSquaresForPieceType(room.fen, pieceType);
  return { ok: true };
}

export function applyHandMove(
  room: HandBrainRoomState,
  playerId: string,
  from: string,
  to: string,
  promotion?: string
): { ok: true } | { ok: false; error: string } {
  if (room.status !== "LIVE") return { ok: false, error: "Game is not live." };
  if (room.seats[room.turn === "w" ? "wHand" : "bHand"]?.playerId !== playerId) {
    return { ok: false, error: "Only the active team's Hand can play this move." };
  }
  chargeHandBrainClock(room);
  if ((room.status as string) !== "LIVE") return { ok: false, error: "Time ran out." };
  if (room.phase !== "HAND") {
    return { ok: false, error: "Wait for your Brain to select a piece type first." };
  }
  if (room.selectedPieceType && !isLowTime(room)) {
    const allowed = getFilteredLegalDestsForPieceType(room.fen, room.selectedPieceType);
    if (!allowed.get(from)?.includes(to)) {
      return { ok: false, error: `Hand must move a ${room.selectedPieceType.toUpperCase()} piece.` };
    }
  }

  // Replaying through the shared rules engine gives real repetition counts, a full PGN and
  // Chess960 castling, none of which survive in a bare FEN.
  const names = { whiteName: "White", blackName: "Black" };
  const base = createInitialGameState({
    id: room.id,
    variant: room.variant,
    initialFen: room.initialFen,
    ...names,
  });
  const next = applyVariantMove(
    {
      ...base,
      fen: room.fen,
      turn: room.turn,
      moves: room.moves.map(
        (m) => ({ ...m, moveNumber: Math.ceil(m.ply / 2) }) as unknown as Chess7MoveRecord
      ),
    },
    { from, to, promotion: promotion && "qrbn".includes(promotion) ? (promotion as "q") : "q" }
  );
  const played = next?.moves.at(-1);
  if (!next || !played) return { ok: false, error: "Illegal move." };

  const over = next.status === "COMPLETED";
  if (!over) {
    if (room.turn === "w") room.whiteTimeMs += room.incrementSeconds * 1000;
    else room.blackTimeMs += room.incrementSeconds * 1000;
  }
  room.moves.push({
    ply: played.ply,
    color: played.color,
    brainPiece: room.selectedPieceType ?? "auto",
    san: played.san,
    from: played.from,
    to: played.to,
    fenAfter: played.fenAfter,
  });
  room.fen = next.fen;
  room.pgn = next.pgn;
  room.turn = next.turn;
  room.selectedPieceType = null;
  room.highlightedSquares = [];
  room.availablePieceTypes = over ? [] : getAvailableHandBrainPieceTypes(next.fen);
  if (over) {
    room.status = "COMPLETED";
    room.result = next.result;
    room.resultReason = next.resultReason;
  } else {
    room.phase = isLowTime(room) ? "HAND" : "BRAIN";
  }
  return { ok: true };
}

function pickBotBrainPiece(room: HandBrainRoomState): HandBrainPieceType {
  const moves = listLegalMoves(room.variant, room.fen);
  const strong = moves.find((m) => m.san.includes("#")) ?? moves.find((m) => m.isCapture || m.san.includes("+"));
  if (strong) return strong.piece;
  // Weight by mobility so the bot does not call the same piece every turn.
  return moves[Math.floor(Math.random() * moves.length)]!.piece;
}

function pickBotHandMove(room: HandBrainRoomState) {
  const moves = listLegalMoves(room.variant, room.fen).filter(
    (m) => !room.selectedPieceType || m.piece === room.selectedPieceType
  );
  return (
    moves.find((m) => m.san.includes("#")) ??
    moves.find((m) => m.isCapture) ??
    moves[Math.floor(Math.random() * moves.length)]
  );
}

/** Seats four queued players: requested roles first, "any" fills the gaps, ratings kept close. */
export function matchHandBrainPlayers(
  queue: QueuePlayer[]
): Array<{ player: QueuePlayer; seat: HandBrainSeatKey }> | null {
  const by = (role: string | null) =>
    queue.filter((q) => {
      const r = q.extra.preferredRole;
      return role ? r === role : r !== "BRAIN" && r !== "HAND";
    });
  const brains = by("BRAIN").slice(0, 2);
  const hands = by("HAND").slice(0, 2);
  const any = by(null);
  while (brains.length < 2 && any.length > 0) brains.push(any.shift()!);
  while (hands.length < 2 && any.length > 0) hands.push(any.shift()!);
  if (brains.length < 2 || hands.length < 2) return null;
  // The stronger Brain plays with the weaker Hand so both teams add up to about the same.
  const [b1, b2] = brains.sort((a, b) => a.rating - b.rating);
  const [h1, h2] = hands.sort((a, b) => a.rating - b.rating);
  return [
    { player: b1!, seat: "wBrain" },
    { player: h2!, seat: "wHand" },
    { player: b2!, seat: "bBrain" },
    { player: h1!, seat: "bHand" },
  ];
}

export async function registerHandBrainRoutes(app: FastifyInstance, io: Server): Promise<void> {
  type Action = SeatAction<HandBrainSeatKey, HandBrainRoomState>;
  const brain_select: Action = (room, _seat, player, p) =>
    applyBrainPick(room, player.playerId, p.pieceType as HandBrainPieceType);
  const hand_move: Action = (room, _seat, player, p) =>
    applyHandMove(room, player.playerId, str(p.from, 2), str(p.to, 2), str(p.promotion, 1));
  const swap_roles: Action = (room, seat) => {
    if (room.status !== "WAITING") return { ok: false, error: "Roles are fixed once the game starts." };
    // Always your own team, whatever the request says.
    const [b, h] = seat.startsWith("w") ? (["wBrain", "wHand"] as const) : (["bBrain", "bHand"] as const);
    [room.seats[b], room.seats[h]] = [room.seats[h], room.seats[b]];
    return { ok: true };
  };

  registerTeamGame<HandBrainSeatKey, HandBrainRoomState>(
    app,
    io,
    {
      prefix: "hb",
      path: "hand-brain",
      label: "Hand & Brain",
      seats: SEATS,
      botNames: {
        wBrain: "Chess7 Brain Bot (W)",
        wHand: "Chess7 Hand Bot (W)",
        bBrain: "Chess7 Brain Bot (B)",
        bHand: "Chess7 Hand Bot (B)",
      },
      defaults: { baseSeconds: 300, incrementSeconds: 3 },
      teamOf: (seat) => seat[0]!,
      create: (body, tc) =>
        createHandBrainRoom({
          ...tc,
          lowTimeAutoHand: body.lowTimeAutoHand !== false,
          variant: body.variant === "chess960" ? "chess960" : "standard",
        }),
      chat: (room) => room.chat,
      resetClock: (room, now) => void (room.lastTickAt = now),
      charge: chargeHandBrainClock,
      msToDeadline(room) {
        const left = activeMs(room);
        return room.phase === "BRAIN" && room.lowTimeAutoHand && left > LOW_TIME_MS ? left - LOW_TIME_MS : left;
      },
      resign(room, seat) {
        const white = seat.startsWith("w");
        room.status = "COMPLETED";
        room.result = white ? "0-1" : "1-0";
        room.resultReason = `${white ? "White" : "Black"} resigned`;
      },
      reset(room, p) {
        if (p.swapRoles) {
          const s = room.seats;
          [s.wBrain, s.wHand, s.bBrain, s.bHand] = [s.wHand, s.wBrain, s.bHand, s.bBrain];
        }
        Object.assign(room, freshGame(room.variant, room.baseSeconds));
      },
      botTurns(room) {
        const seat = `${room.turn}${room.phase === "BRAIN" ? "Brain" : "Hand"}` as HandBrainSeatKey;
        const player = room.seats[seat];
        if (!player?.isBot) return [];
        return [
          {
            key: `${room.moves.length}:${room.phase}`,
            delayMs: isLowTime(room) ? 350 : 800,
            run: () => {
              if (room.phase === "BRAIN") return applyBrainPick(room, player.playerId, pickBotBrainPiece(room)).ok;
              const mv = pickBotHandMove(room);
              return mv ? applyHandMove(room, player.playerId, mv.from, mv.to, mv.promotion).ok : false;
            },
          },
        ];
      },
      match: matchHandBrainPlayers,
    },
    { brain_select, hand_move, swap_roles }
  );
}
