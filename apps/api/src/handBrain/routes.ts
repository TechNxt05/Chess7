import crypto from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { Server, Socket } from "socket.io";
import { Chess } from "chess.js";
import {
  getAvailableHandBrainPieceTypes,
  getFilteredLegalDestsForPieceType,
  getHighlightedSquaresForPieceType,
  getInitialFenForVariant,
  type HandBrainPhase,
  type HandBrainPieceType,
  type HandBrainSeatKey,
} from "@chess7/chess-engine";
import { getAuthUser } from "../lib/auth.js";

export interface HandBrainSeatPlayer {
  playerId: string;
  name: string;
  rating: number;
  isBot: boolean;
}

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
  chat: Array<{ id: string; sender: string; text: string; timestamp: string }>;
}

const rooms = new Map<string, HandBrainRoomState>();
const codeToRoomId = new Map<string, string>();

interface QueueEntry {
  playerId: string;
  name: string;
  rating: number;
  preferredRole: "BRAIN" | "HAND" | "ANY";
  baseSeconds: number;
  incrementSeconds: number;
  socketId?: string;
  enqueuedAt: number;
}

const hbQueue: QueueEntry[] = [];

function genInviteCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export function createHandBrainRoom(opts?: {
  baseSeconds?: number;
  incrementSeconds?: number;
  lowTimeAutoHand?: boolean;
  variant?: "standard" | "chess960";
}): HandBrainRoomState {
  const id = `hb_${crypto.randomUUID().slice(0, 10)}`;
  let inviteCode = genInviteCode();
  while (codeToRoomId.has(inviteCode)) inviteCode = genInviteCode();
  const baseSeconds = opts?.baseSeconds ?? 300;
  const incrementSeconds = opts?.incrementSeconds ?? 3;
  const variant = opts?.variant ?? "standard";
  const startFen = variant === "chess960" ? getInitialFenForVariant("chess960") : new Chess().fen();

  const room: HandBrainRoomState = {
    id,
    inviteCode,
    variant,
    status: "WAITING",
    fen: startFen,
    pgn: "",
    turn: "w",
    phase: "BRAIN",
    selectedPieceType: null,
    availablePieceTypes: getAvailableHandBrainPieceTypes(startFen),
    highlightedSquares: [],
    baseSeconds,
    incrementSeconds,
    lowTimeAutoHand: opts?.lowTimeAutoHand ?? true,
    whiteTimeMs: baseSeconds * 1000,
    blackTimeMs: baseSeconds * 1000,
    lastTickAt: Date.now(),
    seats: {
      wBrain: null,
      wHand: null,
      bBrain: null,
      bHand: null,
    },
    moves: [],
    result: "*",
    resultReason: null,
    chat: [],
  };

  rooms.set(id, room);
  codeToRoomId.set(inviteCode, id);
  return room;
}

function deduplicateSeatName(
  room: HandBrainRoomState,
  desiredName: string,
  playerId: string
): string {
  const clean = desiredName.trim() || "Player 7";
  const taken = new Set(
    Object.values(room.seats)
      .filter((s): s is HandBrainSeatPlayer => Boolean(s && s.playerId !== playerId))
      .map((s) => s.name.toLowerCase())
  );
  if (!taken.has(clean.toLowerCase())) return clean;
  let n = 2;
  while (taken.has(`${clean} (${n})`.toLowerCase())) n++;
  return `${clean} (${n})`;
}

export function applyBrainPick(
  room: HandBrainRoomState,
  playerId: string,
  pieceType: HandBrainPieceType
): { ok: true } | { ok: false; error: string } {
  if (room.status !== "LIVE") return { ok: false, error: "Game is not live." };
  if (room.phase !== "BRAIN") return { ok: false, error: "Not in Brain selection phase." };

  const activeBrainSeat: HandBrainSeatKey = room.turn === "w" ? "wBrain" : "bBrain";
  const brain = room.seats[activeBrainSeat];
  if (!brain || brain.playerId !== playerId) {
    return { ok: false, error: "Only the active team's Brain can pick a piece." };
  }

  if (!room.availablePieceTypes.includes(pieceType)) {
    return { ok: false, error: `No legal moves available for piece '${pieceType}'.` };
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

  const activeHandSeat: HandBrainSeatKey = room.turn === "w" ? "wHand" : "bHand";
  const hand = room.seats[activeHandSeat];
  if (!hand || hand.playerId !== playerId) {
    return { ok: false, error: "Only the active team's Hand can play this move." };
  }

  const teamMs = room.turn === "w" ? room.whiteTimeMs : room.blackTimeMs;
  const lowTimeBypass = room.lowTimeAutoHand && teamMs <= 10_000;

  if (room.phase !== "HAND" && !lowTimeBypass) {
    return { ok: false, error: "Wait for your Brain to select a piece type first." };
  }

  const chess = new Chess(room.fen);
  if (room.selectedPieceType && !lowTimeBypass) {
    const allowed = getFilteredLegalDestsForPieceType(room.fen, room.selectedPieceType);
    const targets = allowed.get(from) ?? [];
    if (!targets.includes(to)) {
      return {
        ok: false,
        error: `Hand must move a ${room.selectedPieceType.toUpperCase()} piece.`,
      };
    }
  }

  try {
    const mv = chess.move({ from, to, promotion: promotion ?? "q" });
    const now = Date.now();
    const elapsed = Math.max(0, now - room.lastTickAt);
    if (room.turn === "w") {
      room.whiteTimeMs = Math.max(0, room.whiteTimeMs - elapsed) + room.incrementSeconds * 1000;
    } else {
      room.blackTimeMs = Math.max(0, room.blackTimeMs - elapsed) + room.incrementSeconds * 1000;
    }
    room.lastTickAt = now;

    room.moves.push({
      ply: room.moves.length + 1,
      color: mv.color,
      brainPiece: room.selectedPieceType ?? "auto",
      san: mv.san,
      from: mv.from,
      to: mv.to,
      fenAfter: chess.fen(),
    });
    room.fen = chess.fen();
    room.pgn = chess.pgn();
    room.turn = chess.turn();
    room.selectedPieceType = null;
    room.highlightedSquares = [];

    if (chess.isCheckmate()) {
      room.status = "COMPLETED";
      room.result = mv.color === "w" ? "1-0" : "0-1";
      room.resultReason = "Checkmate";
      room.availablePieceTypes = [];
    } else if (chess.isDraw()) {
      room.status = "COMPLETED";
      room.result = "1/2-1/2";
      room.resultReason = chess.isStalemate()
        ? "Stalemate"
        : chess.isThreefoldRepetition()
          ? "Threefold repetition"
          : chess.isInsufficientMaterial()
            ? "Insufficient material"
            : "50-move rule";
      room.availablePieceTypes = [];
    } else {
      room.availablePieceTypes = getAvailableHandBrainPieceTypes(room.fen);
      const nextMs = room.turn === "w" ? room.whiteTimeMs : room.blackTimeMs;
      room.phase = room.lowTimeAutoHand && nextMs <= 10_000 ? "HAND" : "BRAIN";
    }

    return { ok: true };
  } catch {
    return { ok: false, error: "Illegal move." };
  }
}

function pickBotBrainPiece(fen: string): HandBrainPieceType {
  const available = getAvailableHandBrainPieceTypes(fen);
  const chess = new Chess(fen);
  const moves = chess.moves({ verbose: true });
  // Prefer checks or high-value captures, else knights/bishops/pawns
  const checking = moves.find((m) => m.san.includes("+") || m.san.includes("#"));
  if (checking && available.includes(checking.piece as HandBrainPieceType)) {
    return checking.piece as HandBrainPieceType;
  }
  const capture = moves.find((m) => Boolean(m.captured));
  if (capture && available.includes(capture.piece as HandBrainPieceType)) {
    return capture.piece as HandBrainPieceType;
  }
  const preferred: HandBrainPieceType[] = ["n", "b", "p", "q", "r", "k"];
  return preferred.find((p) => available.includes(p)) ?? available[0];
}

function pickBotHandMove(
  fen: string,
  pieceType: HandBrainPieceType | null
): { from: string; to: string; promotion?: string } | null {
  const chess = new Chess(fen);
  const moves = chess.moves({ verbose: true });
  const candidates = pieceType ? moves.filter((m) => m.piece === pieceType) : moves;
  if (candidates.length === 0) return null;
  const mate = candidates.find((m) => m.san.includes("#"));
  if (mate) return { from: mate.from, to: mate.to, promotion: mate.promotion };
  const cap = candidates.find((m) => Boolean(m.captured));
  if (cap) return { from: cap.from, to: cap.to, promotion: cap.promotion };
  const chosen = candidates[Math.floor(Math.random() * candidates.length)];
  return { from: chosen.from, to: chosen.to, promotion: chosen.promotion };
}

function scheduleBotTurnIfNeeded(room: HandBrainRoomState, io: Server): void {
  if (room.status !== "LIVE") return;
  const seatKey: HandBrainSeatKey =
    room.phase === "BRAIN"
      ? room.turn === "w"
        ? "wBrain"
        : "bBrain"
      : room.turn === "w"
        ? "wHand"
        : "bHand";
  const seat = room.seats[seatKey];
  if (!seat?.isBot) return;

  setTimeout(() => {
    const live = rooms.get(room.id);
    if (!live || live.status !== "LIVE") return;
    if (live.phase === "BRAIN") {
      const bSeat = live.seats[live.turn === "w" ? "wBrain" : "bBrain"];
      if (!bSeat?.isBot) return;
      const pick = pickBotBrainPiece(live.fen);
      const res = applyBrainPick(live, bSeat.playerId, pick);
      if (res.ok) {
        io.to(`hb:${live.id}`).emit("hb:state", live);
        scheduleBotTurnIfNeeded(live, io);
      }
    } else {
      const hSeat = live.seats[live.turn === "w" ? "wHand" : "bHand"];
      if (!hSeat?.isBot) return;
      const mv = pickBotHandMove(live.fen, live.selectedPieceType);
      if (!mv) return;
      const res = applyHandMove(live, hSeat.playerId, mv.from, mv.to, mv.promotion);
      if (res.ok) {
        io.to(`hb:${live.id}`).emit("hb:state", live);
        scheduleBotTurnIfNeeded(live, io);
      }
    }
  }, 550);
}

/**
 * Attempts to form a rating-balanced 4-player Hand & Brain match from the queue:
 * Hands are paired with similar ratings on the board, and Brains are paired with similar ratings.
 */
export function tryMatchHandBrainQueue(): {
  room: HandBrainRoomState;
  matchedEntries: Array<{ entry: QueueEntry; seat: HandBrainSeatKey }>;
} | null {
  if (hbQueue.length < 4) return null;

  // Group by compatible time control
  const byTc = new Map<string, QueueEntry[]>();
  for (const entry of hbQueue) {
    const key = `${entry.baseSeconds}+${entry.incrementSeconds}`;
    const arr = byTc.get(key) ?? [];
    arr.push(entry);
    byTc.set(key, arr);
  }

  for (const [, group] of byTc) {
    if (group.length < 4) continue;
    const brains = group.filter((g) => g.preferredRole === "BRAIN").sort((a, b) => a.rating - b.rating);
    const hands = group.filter((g) => g.preferredRole === "HAND").sort((a, b) => a.rating - b.rating);
    const anys = group.filter((g) => g.preferredRole === "ANY").sort((a, b) => a.rating - b.rating);

    while (brains.length < 2 && anys.length > 0) brains.push(anys.shift()!);
    while (hands.length < 2 && anys.length > 0) hands.push(anys.shift()!);

    if (brains.length >= 2 && hands.length >= 2) {
      const wBrain = brains[0];
      const bBrain = brains[1];
      const wHand = hands[0];
      const bHand = hands[1];

      const chosen = [wBrain, wHand, bBrain, bHand];
      for (const c of chosen) {
        const idx = hbQueue.findIndex((q) => q.playerId === c.playerId);
        if (idx >= 0) hbQueue.splice(idx, 1);
      }

      const room = createHandBrainRoom({
        baseSeconds: wBrain.baseSeconds,
        incrementSeconds: wBrain.incrementSeconds,
        lowTimeAutoHand: true,
      });
      room.seats.wBrain = { playerId: wBrain.playerId, name: wBrain.name, rating: wBrain.rating, isBot: false };
      room.seats.wHand = { playerId: wHand.playerId, name: wHand.name, rating: wHand.rating, isBot: false };
      room.seats.bBrain = { playerId: bBrain.playerId, name: bBrain.name, rating: bBrain.rating, isBot: false };
      room.seats.bHand = { playerId: bHand.playerId, name: bHand.name, rating: bHand.rating, isBot: false };
      room.status = "LIVE";
      room.lastTickAt = Date.now();

      return {
        room,
        matchedEntries: [
          { entry: wBrain, seat: "wBrain" },
          { entry: wHand, seat: "wHand" },
          { entry: bBrain, seat: "bBrain" },
          { entry: bHand, seat: "bHand" },
        ],
      };
    }
  }
  return null;
}

export async function registerHandBrainRoutes(
  app: FastifyInstance,
  io: Server
): Promise<void> {
  // Periodic 1s clock ticker for active Hand & Brain rooms
  setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      if (room.status !== "LIVE") continue;
      const elapsed = now - room.lastTickAt;
      if (elapsed < 1000) continue;

      if (room.turn === "w") {
        room.whiteTimeMs = Math.max(0, room.whiteTimeMs - elapsed);
        if (room.whiteTimeMs === 0) {
          room.status = "COMPLETED";
          room.result = "0-1";
          room.resultReason = "White flagged on time";
        } else if (room.lowTimeAutoHand && room.whiteTimeMs <= 10_000 && room.phase === "BRAIN") {
          room.phase = "HAND";
          room.selectedPieceType = null;
          room.highlightedSquares = [];
        }
      } else {
        room.blackTimeMs = Math.max(0, room.blackTimeMs - elapsed);
        if (room.blackTimeMs === 0) {
          room.status = "COMPLETED";
          room.result = "1-0";
          room.resultReason = "Black flagged on time";
        } else if (room.lowTimeAutoHand && room.blackTimeMs <= 10_000 && room.phase === "BRAIN") {
          room.phase = "HAND";
          room.selectedPieceType = null;
          room.highlightedSquares = [];
        }
      }
      room.lastTickAt = now;
      io.to(`hb:${room.id}`).emit("hb:state", room);
    }
  }, 1000);

  app.post("/api/hand-brain/rooms", async (req) => {
    const auth = getAuthUser(req);
    const body = (req.body ?? {}) as {
      baseSeconds?: number;
      incrementSeconds?: number;
      lowTimeAutoHand?: boolean;
      variant?: "standard" | "chess960";
      playerId?: string;
      playerName?: string;
      rating?: number;
      preferredSeat?: HandBrainSeatKey;
    };

    const room = createHandBrainRoom({
      baseSeconds: body.baseSeconds ?? 300,
      incrementSeconds: body.incrementSeconds ?? 3,
      lowTimeAutoHand: body.lowTimeAutoHand ?? true,
      variant: body.variant ?? "standard",
    });

    const pid = auth?.userId || body.playerId || `guest_${crypto.randomUUID().slice(0, 8)}`;
    const pname = auth?.username || body.playerName || "Player 7";
    const seat: HandBrainSeatKey = body.preferredSeat ?? "wBrain";
    room.seats[seat] = {
      playerId: pid,
      name: deduplicateSeatName(room, pname, pid),
      rating: body.rating ?? 1200,
      isBot: false,
    };

    return { room, assignedSeat: seat, playerId: pid };
  });

  app.post("/api/hand-brain/join-code", async (req, reply) => {
    const body = (req.body ?? {}) as { code?: string };
    const code = (body.code ?? "").trim().toUpperCase();
    const roomId = codeToRoomId.get(code);
    if (!roomId) return reply.code(404).send({ error: "Hand & Brain room code not found." });
    const room = rooms.get(roomId);
    if (!room) return reply.code(404).send({ error: "Room expired." });
    return { roomId: room.id, room };
  });

  app.get("/api/hand-brain/rooms/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const room = rooms.get(id);
    if (!room) return reply.code(404).send({ error: "Hand & Brain room not found." });
    return { room };
  });

  app.post("/api/hand-brain/queue", async (req) => {
    const auth = getAuthUser(req);
    const body = (req.body ?? {}) as {
      playerId?: string;
      playerName?: string;
      rating?: number;
      preferredRole?: "BRAIN" | "HAND" | "ANY";
      baseSeconds?: number;
      incrementSeconds?: number;
      socketId?: string;
    };

    const playerId = auth?.userId || body.playerId || `guest_${crypto.randomUUID().slice(0, 8)}`;
    const existingIdx = hbQueue.findIndex((q) => q.playerId === playerId);
    if (existingIdx >= 0) hbQueue.splice(existingIdx, 1);

    hbQueue.push({
      playerId,
      name: auth?.username || body.playerName || "Player 7",
      rating: body.rating ?? 1200,
      preferredRole: body.preferredRole ?? "ANY",
      baseSeconds: body.baseSeconds ?? 300,
      incrementSeconds: body.incrementSeconds ?? 3,
      socketId: body.socketId,
      enqueuedAt: Date.now(),
    });

    const match = tryMatchHandBrainQueue();
    if (match) {
      for (const m of match.matchedEntries) {
        if (m.entry.socketId) {
          io.to(m.entry.socketId).emit("hb:matched", {
            roomId: match.room.id,
            seat: m.seat,
            room: match.room,
          });
        }
      }
      const selfSeat = match.matchedEntries.find((m) => m.entry.playerId === playerId)?.seat;
      return { matched: true, roomId: match.room.id, seat: selfSeat, room: match.room };
    }

    return { matched: false, queued: true, queueSize: hbQueue.length, playerId };
  });

  io.on("connection", (socket: Socket) => {
    socket.on("hb:join_room", ({ roomId }: { roomId: string }) => {
      const room = rooms.get(roomId);
      if (!room) return;
      void socket.join(`hb:${roomId}`);
      socket.emit("hb:state", room);
    });

    socket.on(
      "hb:claim_seat",
      ({
        roomId,
        seat,
        playerId,
        name,
        rating,
      }: {
        roomId: string;
        seat: HandBrainSeatKey;
        playerId: string;
        name: string;
        rating?: number;
      }) => {
        const room = rooms.get(roomId);
        if (!room || room.status !== "WAITING") return;
        const current = room.seats[seat];
        if (current && !current.isBot && current.playerId !== playerId) return;

        // Remove player from any previous seat in this room
        (Object.keys(room.seats) as HandBrainSeatKey[]).forEach((k) => {
          if (room.seats[k]?.playerId === playerId) room.seats[k] = null;
        });

        room.seats[seat] = {
          playerId,
          name: deduplicateSeatName(room, name, playerId),
          rating: rating ?? 1200,
          isBot: false,
        };
        io.to(`hb:${roomId}`).emit("hb:state", room);
      }
    );

    socket.on("hb:leave_seat", ({ roomId, playerId }: { roomId: string; playerId: string }) => {
      const room = rooms.get(roomId);
      if (!room || room.status !== "WAITING") return;
      (Object.keys(room.seats) as HandBrainSeatKey[]).forEach((k) => {
        if (room.seats[k]?.playerId === playerId) room.seats[k] = null;
      });
      io.to(`hb:${roomId}`).emit("hb:state", room);
    });

    socket.on("hb:swap_roles", ({ roomId, team }: { roomId: string; team: "w" | "b" }) => {
      const room = rooms.get(roomId);
      if (!room || room.status !== "WAITING") return;
      const bKey: HandBrainSeatKey = team === "w" ? "wBrain" : "bBrain";
      const hKey: HandBrainSeatKey = team === "w" ? "wHand" : "bHand";
      const tmp = room.seats[bKey];
      room.seats[bKey] = room.seats[hKey];
      room.seats[hKey] = tmp;
      io.to(`hb:${roomId}`).emit("hb:state", room);
    });

    socket.on("hb:fill_bots", ({ roomId }: { roomId: string }) => {
      const room = rooms.get(roomId);
      if (!room || room.status !== "WAITING") return;
      const labels: Record<HandBrainSeatKey, string> = {
        wBrain: "Chess7 Brain Bot (W)",
        wHand: "Chess7 Hand Bot (W)",
        bBrain: "Chess7 Brain Bot (B)",
        bHand: "Chess7 Hand Bot (B)",
      };
      (Object.keys(room.seats) as HandBrainSeatKey[]).forEach((k) => {
        if (!room.seats[k]) {
          room.seats[k] = {
            playerId: `bot_${k}_${room.id}`,
            name: labels[k],
            rating: 1450,
            isBot: true,
          };
        }
      });
      io.to(`hb:${roomId}`).emit("hb:state", room);
    });

    socket.on("hb:start", ({ roomId }: { roomId: string }) => {
      const room = rooms.get(roomId);
      if (!room || room.status !== "WAITING") return;
      // Auto-fill any empty seats with Bots so 1/2/3/4 friends can start immediately
      const labels: Record<HandBrainSeatKey, string> = {
        wBrain: "Chess7 Brain Bot (W)",
        wHand: "Chess7 Hand Bot (W)",
        bBrain: "Chess7 Brain Bot (B)",
        bHand: "Chess7 Hand Bot (B)",
      };
      (Object.keys(room.seats) as HandBrainSeatKey[]).forEach((k) => {
        if (!room.seats[k]) {
          room.seats[k] = {
            playerId: `bot_${k}_${room.id}`,
            name: labels[k],
            rating: 1450,
            isBot: true,
          };
        }
      });
      room.status = "LIVE";
      room.lastTickAt = Date.now();
      io.to(`hb:${roomId}`).emit("hb:state", room);
      scheduleBotTurnIfNeeded(room, io);
    });

    socket.on(
      "hb:brain_select",
      ({
        roomId,
        playerId,
        pieceType,
      }: {
        roomId: string;
        playerId: string;
        pieceType: HandBrainPieceType;
      }) => {
        const room = rooms.get(roomId);
        if (!room) return;
        const res = applyBrainPick(room, playerId, pieceType);
        if (!res.ok) {
          socket.emit("hb:error", { error: res.error });
          return;
        }
        io.to(`hb:${roomId}`).emit("hb:state", room);
        scheduleBotTurnIfNeeded(room, io);
      }
    );

    socket.on(
      "hb:hand_move",
      ({
        roomId,
        playerId,
        from,
        to,
        promotion,
      }: {
        roomId: string;
        playerId: string;
        from: string;
        to: string;
        promotion?: string;
      }) => {
        const room = rooms.get(roomId);
        if (!room) return;
        const res = applyHandMove(room, playerId, from, to, promotion);
        if (!res.ok) {
          socket.emit("hb:error", { error: res.error });
          return;
        }
        io.to(`hb:${roomId}`).emit("hb:state", room);
        scheduleBotTurnIfNeeded(room, io);
      }
    );

    socket.on("hb:resign", ({ roomId, playerId }: { roomId: string; playerId: string }) => {
      const room = rooms.get(roomId);
      if (!room || room.status !== "LIVE") return;
      const isWhite =
        room.seats.wBrain?.playerId === playerId || room.seats.wHand?.playerId === playerId;
      const isBlack =
        room.seats.bBrain?.playerId === playerId || room.seats.bHand?.playerId === playerId;
      if (!isWhite && !isBlack) return;
      room.status = "COMPLETED";
      room.result = isWhite ? "0-1" : "1-0";
      room.resultReason = isWhite ? "White resigned" : "Black resigned";
      io.to(`hb:${roomId}`).emit("hb:state", room);
    });

    socket.on(
      "hb:rematch",
      ({ roomId, swapRoles }: { roomId: string; swapRoles?: boolean }) => {
        const room = rooms.get(roomId);
        if (!room || room.status !== "COMPLETED") return;
        if (swapRoles) {
          const wb = room.seats.wBrain;
          room.seats.wBrain = room.seats.wHand;
          room.seats.wHand = wb;
          const bb = room.seats.bBrain;
          room.seats.bBrain = room.seats.bHand;
          room.seats.bHand = bb;
        }
        const startFen = new Chess().fen();
        room.fen = startFen;
        room.pgn = "";
        room.turn = "w";
        room.phase = "BRAIN";
        room.selectedPieceType = null;
        room.availablePieceTypes = getAvailableHandBrainPieceTypes(startFen);
        room.highlightedSquares = [];
        room.whiteTimeMs = room.baseSeconds * 1000;
        room.blackTimeMs = room.baseSeconds * 1000;
        room.lastTickAt = Date.now();
        room.moves = [];
        room.result = "*";
        room.resultReason = null;
        room.status = "LIVE";
        io.to(`hb:${roomId}`).emit("hb:state", room);
        scheduleBotTurnIfNeeded(room, io);
      }
    );

    socket.on(
      "hb:chat",
      ({ roomId, sender, text }: { roomId: string; sender: string; text: string }) => {
        const room = rooms.get(roomId);
        if (!room || !text.trim()) return;
        const msg = {
          id: crypto.randomUUID(),
          sender: sender.trim() || "Player",
          text: text.trim().slice(0, 240),
          timestamp: new Date().toISOString(),
        };
        room.chat.push(msg);
        io.to(`hb:${roomId}`).emit("hb:chat_message", msg);
      }
    );

    socket.on("disconnect", () => {
      const idx = hbQueue.findIndex((q) => q.socketId === socket.id);
      if (idx >= 0) hbQueue.splice(idx, 1);
    });
  });
}
