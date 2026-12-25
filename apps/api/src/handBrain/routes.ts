import crypto from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { Server } from "socket.io";
import {
  applyVariantMove,
  canSetRoleSwitch,
  createInitialGameState,
  getAvailableHandBrainPieceTypes,
  getFilteredLegalDestsForPieceType,
  getHighlightedSquaresForPieceType,
  getInitialFenForVariant,
  hasWinningMaterial,
  listLegalMoves,
  movesUntilRoleSwitch,
  ROLE_SWITCH_DEFAULT,
  ROLE_SWITCH_MAX,
  ROLE_SWITCH_MIN,
  type Chess7MoveRecord,
  type HandBrainPhase,
  type HandBrainPieceType,
  type HandBrainRoleSwitch,
  type HandBrainSeatKey,
} from "@chess7/chess-engine";
import { clampInt, str } from "../lib/http.js";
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
  /** This move made the team's Brain and Hand trade places. */
  switchedRoles?: boolean;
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
  /** Null for the classic game. Missing on rooms saved before this existed. */
  roleSwitch?: HandBrainRoleSwitch | null;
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
const BOT_NAMES: Record<HandBrainSeatKey, string> = {
  wBrain: "Chess7 Brain Bot (W)",
  wHand: "Chess7 Hand Bot (W)",
  bBrain: "Chess7 Brain Bot (B)",
  bHand: "Chess7 Hand Bot (B)",
};
/** Below this the Hand may play any piece without waiting for the Brain. */
const LOW_TIME_MS = 10_000;

const activeMs = (room: HandBrainRoomState) => (room.turn === "w" ? room.whiteTimeMs : room.blackTimeMs);
/** Trades a team's Brain and Hand. A bot is named after its seat, so it takes on the new seat's identity. */
function swapTeamRoles(room: HandBrainRoomState, color: "w" | "b"): void {
  const [b, h] = [`${color}Brain`, `${color}Hand`] as const;
  [room.seats[b], room.seats[h]] = [room.seats[h], room.seats[b]];
  for (const s of [b, h]) {
    const p = room.seats[s];
    if (p?.isBot) room.seats[s] = { ...p, playerId: `bot_${s}_${room.id}`, name: BOT_NAMES[s] };
  }
}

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
  roleSwitch?: HandBrainRoleSwitch | null;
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
    roleSwitch: opts?.roleSwitch ?? null,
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
  // The last of this team's moves before a switch. Nothing is left to switch for once the game is over.
  const switchedRoles = !over && movesUntilRoleSwitch(room.roleSwitch, played.color, room.moves) === 1;
  room.moves.push({
    ply: played.ply,
    color: played.color,
    brainPiece: room.selectedPieceType ?? "auto",
    san: played.san,
    from: played.from,
    to: played.to,
    fenAfter: played.fenAfter,
    ...(switchedRoles ? { switchedRoles } : {}),
  });
  if (switchedRoles) swapTeamRoles(room, played.color);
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

/** Between games: sets how often roles trade, for `team` or for both when the number is shared. */
export function setRoleSwitchEvery(
  room: HandBrainRoomState,
  seat: HandBrainSeatKey,
  team: unknown,
  every: unknown
): { ok: true } | { ok: false; error: string } {
  const rs = room.roleSwitch;
  if (!rs) return { ok: false, error: "Roles do not switch in this room." };
  if (room.status === "LIVE") return { ok: false, error: "This is fixed once the game starts." };
  const color = team === "w" || team === "b" ? team : (seat[0] as "w" | "b");
  if (!canSetRoleSwitch(rs, room.seats, seat, color)) {
    return { ok: false, error: "The other team sets its own number." };
  }
  const n = clampInt(every, ROLE_SWITCH_MIN, ROLE_SWITCH_MAX, rs[color]);
  room.roleSwitch = rs.mode === "same" ? { ...rs, w: n, b: n } : { ...rs, [color]: n };
  return { ok: true };
}

/** Sets up the next game. Everyone starts it in the role they started the last one, unless they swap. */
export function resetHandBrainRoom(room: HandBrainRoomState, swapRoles: boolean): void {
  for (const color of ["w", "b"] as const) {
    const switches = room.moves.filter((m) => m.color === color && m.switchedRoles).length;
    if ((switches % 2 === 1) !== swapRoles) swapTeamRoles(room, color);
  }
  Object.assign(room, freshGame(room.variant, room.baseSeconds));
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
    swapTeamRoles(room, seat[0] as "w" | "b");
    return { ok: true };
  };
  const set_role_switch: Action = (room, seat, _player, p) => setRoleSwitchEvery(room, seat, p.team, p.every);

  registerTeamGame<HandBrainSeatKey, HandBrainRoomState>(
    app,
    io,
    {
      prefix: "hb",
      path: "hand-brain",
      label: "Hand & Brain",
      seats: SEATS,
      botNames: BOT_NAMES,
      defaults: { baseSeconds: 300, incrementSeconds: 3 },
      teamOf: (seat) => seat[0]!,
      create: (body, tc) => {
        const mode = body.roleSwitchMode;
        const every = clampInt(body.roleSwitchEvery, ROLE_SWITCH_MIN, ROLE_SWITCH_MAX, ROLE_SWITCH_DEFAULT);
        return createHandBrainRoom({
          ...tc,
          lowTimeAutoHand: body.lowTimeAutoHand !== false,
          variant: body.variant === "chess960" ? "chess960" : "standard",
          roleSwitch: mode === "same" || mode === "perTeam" ? { mode, w: every, b: every } : null,
        });
      },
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
      reset: (room, p) => resetHandBrainRoom(room, Boolean(p.swapRoles)),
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
    { brain_select, hand_move, swap_roles, set_role_switch }
  );
}
