import crypto from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { Server } from "socket.io";
import {
  applyBughouseMove,
  createInitialBughouseBoard,
  getBughouseLegalMoves,
  type BughouseBoardId,
  type BughouseBoardState,
  type BughouseDropRole,
  type BughouseSeatKey,
} from "@chess7/chess-engine";
import { str } from "../lib/http.js";
import {
  newTeamCode,
  registerTeamGame,
  type ChatMessage,
  type SeatAction,
  type TeamSeatPlayer,
} from "../team/lobby.js";

export type BughouseSeatPlayer = TeamSeatPlayer;

export interface BughouseMoveEntry {
  ply: number;
  color: "w" | "b";
  san: string;
  transferredRole: BughouseDropRole | null;
}

export interface BughouseRoomState {
  id: string;
  inviteCode: string;
  ruleset: "standard" | "kingofthehill";
  status: "WAITING" | "LIVE" | "COMPLETED";
  baseSeconds: number;
  incrementSeconds: number;
  boardA: BughouseBoardState;
  boardB: BughouseBoardState;
  clocks: {
    aWhiteMs: number;
    aBlackMs: number;
    bWhiteMs: number;
    bBlackMs: number;
    lastTickAt: number;
  };
  seats: Record<BughouseSeatKey, BughouseSeatPlayer | null>;
  movesA: BughouseMoveEntry[];
  movesB: BughouseMoveEntry[];
  winnerTeam: "A" | "B" | "DRAW" | null;
  decidedOnBoard: BughouseBoardId | null;
  resultReason: string | null;
  publicChat: ChatMessage[];
}

export type BughouseMoveInput =
  | { kind: "normal"; from: string; to: string; promotion?: "q" | "r" | "b" | "n" }
  | { kind: "drop"; role: BughouseDropRole; to: string };

const SEATS: readonly BughouseSeatKey[] = ["aWhite", "aBlack", "bBlack", "bWhite"];
const DROP_ROLES: readonly BughouseDropRole[] = ["pawn", "knight", "bishop", "rook", "queen"];
const PIECE_VALUE = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9 };
const CLOCK_KEY = {
  aWhite: "aWhiteMs",
  aBlack: "aBlackMs",
  bWhite: "bWhiteMs",
  bBlack: "bBlackMs",
} as const;

export function getSeatTeam(seat: BughouseSeatKey): "A" | "B" {
  return seat === "aWhite" || seat === "bBlack" ? "A" : "B";
}

const seatOn = (boardId: BughouseBoardId, turn: "w" | "b"): BughouseSeatKey =>
  boardId === "A" ? (turn === "w" ? "aWhite" : "aBlack") : turn === "w" ? "bWhite" : "bBlack";
const activeSeats = (room: BughouseRoomState): BughouseSeatKey[] => [
  seatOn("A", room.boardA.turn),
  seatOn("B", room.boardB.turn),
];

function freshMatch(baseSeconds: number) {
  const ms = baseSeconds * 1000;
  return {
    boardA: createInitialBughouseBoard(),
    boardB: createInitialBughouseBoard(),
    clocks: { aWhiteMs: ms, aBlackMs: ms, bWhiteMs: ms, bBlackMs: ms, lastTickAt: Date.now() },
    movesA: [] as BughouseMoveEntry[],
    movesB: [] as BughouseMoveEntry[],
    winnerTeam: null,
    decidedOnBoard: null,
    resultReason: null,
  };
}

export function createBughouseRoom(opts?: {
  baseSeconds?: number;
  incrementSeconds?: number;
  ruleset?: "standard" | "kingofthehill";
}): BughouseRoomState {
  const baseSeconds = opts?.baseSeconds ?? 180;
  return {
    id: `bh_${crypto.randomUUID().slice(0, 10)}`,
    inviteCode: newTeamCode(),
    ruleset: opts?.ruleset ?? "standard",
    status: "WAITING",
    baseSeconds,
    incrementSeconds: opts?.incrementSeconds ?? 0,
    seats: { aWhite: null, aBlack: null, bBlack: null, bWhite: null },
    publicChat: [],
    ...freshMatch(baseSeconds),
  };
}

/** Charges both running clocks and ends the match if one of them has run out. */
export function chargeBughouseClocks(room: BughouseRoomState, now = Date.now()): void {
  if (room.status !== "LIVE") return;
  const elapsed = Math.max(0, now - room.clocks.lastTickAt);
  room.clocks.lastTickAt = now;
  // If both flags fell since the last check, the clock with less time left fell first.
  let flagged: BughouseSeatKey | null = null;
  let lowest = 0;
  for (const seat of activeSeats(room)) {
    const left = room.clocks[CLOCK_KEY[seat]] - elapsed;
    room.clocks[CLOCK_KEY[seat]] = Math.max(0, left);
    if (left <= 0 && (flagged === null || left < lowest)) {
      flagged = seat;
      lowest = left;
    }
  }
  if (!flagged) return;
  const loser = getSeatTeam(flagged);
  room.status = "COMPLETED";
  room.winnerTeam = loser === "A" ? "B" : "A";
  room.decidedOnBoard = flagged.startsWith("a") ? "A" : "B";
  room.resultReason = `Team ${room.winnerTeam} won — ${room.seats[flagged]?.name ?? "A player"} ran out of time on Board ${room.decidedOnBoard}`;
}

export function playBughouseRoomMove(
  room: BughouseRoomState,
  playerId: string,
  boardId: BughouseBoardId,
  move: BughouseMoveInput
): { ok: true } | { ok: false; error: string } {
  if (room.status !== "LIVE") return { ok: false, error: "Bughouse match is not live." };
  const source = boardId === "A" ? room.boardA : room.boardB;
  const partner = boardId === "A" ? room.boardB : room.boardA;
  const seat = seatOn(boardId, source.turn);
  if (room.seats[seat]?.playerId !== playerId) {
    return { ok: false, error: "Not your turn or wrong board." };
  }

  const applied = applyBughouseMove({ sourceFen: source.fen, partnerFen: partner.fen, move });
  if (!applied) return { ok: false, error: "Illegal Bughouse move or drop." };

  chargeBughouseClocks(room);
  if ((room.status as string) !== "LIVE") return { ok: false, error: "Time ran out." };
  room.clocks[CLOCK_KEY[seat]] += room.incrementSeconds * 1000;

  // The other board only gained a reserve piece, so its last-move highlight stays.
  const partnerBoard = { ...applied.partnerBoard, lastMove: partner.lastMove };
  room.boardA = boardId === "A" ? applied.sourceBoard : partnerBoard;
  room.boardB = boardId === "A" ? partnerBoard : applied.sourceBoard;
  const log = boardId === "A" ? room.movesA : room.movesB;
  log.push({
    ply: log.length + 1,
    color: source.turn,
    san: applied.san,
    transferredRole: applied.transferredRole,
  });

  const byHill =
    room.ruleset === "kingofthehill" &&
    applied.san.startsWith("K") &&
    ["e4", "d4", "e5", "d5"].includes(move.to);
  if (applied.sourceBoard.isCheckmate || byHill) {
    room.status = "COMPLETED";
    room.decidedOnBoard = boardId;
    room.winnerTeam = getSeatTeam(seat);
    room.resultReason = `Team ${room.winnerTeam} won by ${byHill ? "King of the Hill" : "checkmate"} on Board ${boardId}`;
  } else if (applied.sourceBoard.isDraw) {
    room.status = "COMPLETED";
    room.decidedOnBoard = boardId;
    room.winnerTeam = "DRAW";
    room.resultReason = `Draw on Board ${boardId}`;
  }
  return { ok: true };
}

/** A light bot: mates when it can, otherwise prefers winning material, checks and useful drops. */
export function pickBughouseBotMove(board: BughouseBoardState, partner: BughouseBoardState): BughouseMoveInput | null {
  const legal = getBughouseLegalMoves(board.fen);
  const options: BughouseMoveInput[] = [];
  for (const [from, tos] of legal.dests) for (const to of tos) options.push({ kind: "normal", from, to });
  for (const role of DROP_ROLES) for (const to of legal.dropDests[role]) options.push({ kind: "drop", role, to });
  let best: BughouseMoveInput | null = null;
  let bestScore = -Infinity;
  // Trying every drop square is slow, so sample when there are many options.
  const sample = options.length <= 60 ? options : options.sort(() => Math.random() - 0.5).slice(0, 60);
  for (const move of sample) {
    const res = applyBughouseMove({ sourceFen: board.fen, partnerFen: partner.fen, move });
    if (!res) continue;
    if (res.sourceBoard.isCheckmate) return move;
    const score =
      (res.transferredRole ? PIECE_VALUE[res.transferredRole] : 0) +
      (res.sourceBoard.inCheck ? 1.5 : 0) +
      (move.kind === "drop" ? 0.6 : 0) +
      Math.random() * 1.5;
    if (score > bestScore) {
      best = move;
      bestScore = score;
    }
  }
  return best;
}

function parseMove(raw: unknown): BughouseMoveInput | null {
  const m = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const to = str(m.to, 2);
  if (m.kind === "drop") {
    const role = m.role as BughouseDropRole;
    return DROP_ROLES.includes(role) ? { kind: "drop", role, to } : null;
  }
  const promo = str(m.promotion, 1);
  return {
    kind: "normal",
    from: str(m.from, 2),
    to,
    promotion: promo && "qrbn".includes(promo) ? (promo as "q") : undefined,
  };
}

export async function registerBughouseRoutes(app: FastifyInstance, io: Server): Promise<void> {
  const move: SeatAction<BughouseSeatKey, BughouseRoomState> = (room, seat, player, p) => {
    const input = parseMove(p.move);
    if (!input) return { ok: false, error: "Illegal Bughouse move or drop." };
    // The seat decides the board, so a player can never touch the other one.
    return playBughouseRoomMove(room, player.playerId, seat.startsWith("a") ? "A" : "B", input);
  };

  registerTeamGame<BughouseSeatKey, BughouseRoomState>(
    app,
    io,
    {
      prefix: "bh",
      path: "bughouse",
      label: "Bughouse",
      seats: SEATS,
      botNames: {
        aWhite: "Bot A1 (Board A W)",
        aBlack: "Bot B1 (Board A B)",
        bBlack: "Bot A2 (Board B B)",
        bWhite: "Bot B2 (Board B W)",
      },
      defaults: { baseSeconds: 180, incrementSeconds: 0 },
      teamOf: getSeatTeam,
      create: (body, tc) =>
        createBughouseRoom({
          ...tc,
          ruleset: body.ruleset === "kingofthehill" ? "kingofthehill" : "standard",
        }),
      chat: (room) => room.publicChat,
      resetClock: (room, now) => void (room.clocks.lastTickAt = now),
      charge: chargeBughouseClocks,
      msToDeadline: (room) => Math.min(...activeSeats(room).map((s) => room.clocks[CLOCK_KEY[s]])),
      resign(room, seat) {
        const team = getSeatTeam(seat);
        room.status = "COMPLETED";
        room.winnerTeam = team === "A" ? "B" : "A";
        room.decidedOnBoard = seat.startsWith("a") ? "A" : "B";
        room.resultReason = `Team ${room.winnerTeam} won — ${room.seats[seat]?.name ?? `Team ${team}`} resigned`;
      },
      reset: (room) => void Object.assign(room, freshMatch(room.baseSeconds)),
      botTurns: (room) =>
        (["A", "B"] as const).flatMap((id) => {
          const board = id === "A" ? room.boardA : room.boardB;
          const partner = id === "A" ? room.boardB : room.boardA;
          const player = room.seats[seatOn(id, board.turn)];
          if (!player?.isBot) return [];
          return [
            {
              // The reserve is part of the FEN, so a waiting bot wakes up when a piece arrives.
              key: `${id}:${(id === "A" ? room.movesA : room.movesB).length}:${board.fen}`,
              delayMs: 900 + Math.floor(Math.random() * 900),
              run: () => {
                const pick = pickBughouseBotMove(board, partner);
                return pick ? playBughouseRoomMove(room, player.playerId, id, pick).ok : false;
              },
            },
          ];
        }),
      match(queue) {
        // Strongest with weakest against the middle two keeps the teams even.
        const [a, b, c, d] = queue.slice(0, 4).sort((x, y) => x.rating - y.rating);
        return [
          { player: a!, seat: "aWhite" },
          { player: d!, seat: "bBlack" },
          { player: b!, seat: "aBlack" },
          { player: c!, seat: "bWhite" },
        ];
      },
    },
    { move }
  );
}
