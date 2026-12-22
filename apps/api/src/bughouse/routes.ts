import crypto from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { Server, Socket } from "socket.io";
import {
  applyBughouseMove,
  createInitialBughouseBoard,
  getBughouseLegalMoves,
  type BughouseBoardId,
  type BughouseBoardState,
  type BughouseDropRole,
  type BughouseSeatKey,
} from "@chess7/chess-engine";
import { getAuthUser } from "../lib/auth.js";

export interface BughouseSeatPlayer {
  playerId: string;
  name: string;
  rating: number;
  isBot: boolean;
}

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
  publicChat: Array<{ id: string; sender: string; text: string; timestamp: string }>;
}

const rooms = new Map<string, BughouseRoomState>();
const codeToRoomId = new Map<string, string>();

interface BhQueueEntry {
  playerId: string;
  name: string;
  rating: number;
  baseSeconds: number;
  incrementSeconds: number;
  socketId?: string;
}

const bhQueue: BhQueueEntry[] = [];

function genCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export function getSeatTeam(seat: BughouseSeatKey): "A" | "B" {
  return seat === "aWhite" || seat === "bBlack" ? "A" : "B";
}

export function createBughouseRoom(opts?: {
  baseSeconds?: number;
  incrementSeconds?: number;
  ruleset?: "standard" | "kingofthehill";
}): BughouseRoomState {
  const id = `bh_${crypto.randomUUID().slice(0, 10)}`;
  let inviteCode = genCode();
  while (codeToRoomId.has(inviteCode)) inviteCode = genCode();
  const baseSeconds = opts?.baseSeconds ?? 180;
  const incrementSeconds = opts?.incrementSeconds ?? 0;

  const room: BughouseRoomState = {
    id,
    inviteCode,
    ruleset: opts?.ruleset ?? "standard",
    status: "WAITING",
    baseSeconds,
    incrementSeconds,
    boardA: createInitialBughouseBoard(),
    boardB: createInitialBughouseBoard(),
    clocks: {
      aWhiteMs: baseSeconds * 1000,
      aBlackMs: baseSeconds * 1000,
      bWhiteMs: baseSeconds * 1000,
      bBlackMs: baseSeconds * 1000,
      lastTickAt: Date.now(),
    },
    seats: {
      aWhite: null,
      aBlack: null,
      bBlack: null,
      bWhite: null,
    },
    movesA: [],
    movesB: [],
    winnerTeam: null,
    decidedOnBoard: null,
    resultReason: null,
    publicChat: [],
  };

  rooms.set(id, room);
  codeToRoomId.set(inviteCode, id);
  return room;
}

function deduplicateName(room: BughouseRoomState, desired: string, playerId: string): string {
  const clean = desired.trim() || "Player 7";
  const taken = new Set(
    Object.values(room.seats)
      .filter((s): s is BughouseSeatPlayer => Boolean(s && s.playerId !== playerId))
      .map((s) => s.name.toLowerCase())
  );
  if (!taken.has(clean.toLowerCase())) return clean;
  let n = 2;
  while (taken.has(`${clean} (${n})`.toLowerCase())) n++;
  return `${clean} (${n})`;
}

export function playBughouseRoomMove(
  room: BughouseRoomState,
  playerId: string,
  boardId: BughouseBoardId,
  move:
    | { kind: "normal"; from: string; to: string; promotion?: "q" | "r" | "b" | "n" }
    | { kind: "drop"; role: BughouseDropRole; to: string }
): { ok: true } | { ok: false; error: string } {
  if (room.status !== "LIVE") return { ok: false, error: "Bughouse match is not live." };

  const sourceBoard = boardId === "A" ? room.boardA : room.boardB;
  const partnerBoard = boardId === "A" ? room.boardB : room.boardA;

  const expectedSeatKey: BughouseSeatKey =
    boardId === "A"
      ? sourceBoard.turn === "w"
        ? "aWhite"
        : "aBlack"
      : sourceBoard.turn === "w"
        ? "bWhite"
        : "bBlack";

  const seatPlayer = room.seats[expectedSeatKey];
  if (!seatPlayer || seatPlayer.playerId !== playerId) {
    return { ok: false, error: "Not your turn or wrong board." };
  }

  const applied = applyBughouseMove({
    sourceFen: sourceBoard.fen,
    partnerFen: partnerBoard.fen,
    move,
  });

  if (!applied) return { ok: false, error: "Illegal Bughouse move or drop." };

  const now = Date.now();
  const elapsed = Math.max(0, now - room.clocks.lastTickAt);
  // Deduct elapsed from active sides on both boards before adding increment to mover
  if (room.boardA.turn === "w") room.clocks.aWhiteMs = Math.max(0, room.clocks.aWhiteMs - elapsed);
  else room.clocks.aBlackMs = Math.max(0, room.clocks.aBlackMs - elapsed);
  if (room.boardB.turn === "w") room.clocks.bWhiteMs = Math.max(0, room.clocks.bWhiteMs - elapsed);
  else room.clocks.bBlackMs = Math.max(0, room.clocks.bBlackMs - elapsed);
  room.clocks.lastTickAt = now;

  if (room.incrementSeconds > 0) {
    const inc = room.incrementSeconds * 1000;
    if (expectedSeatKey === "aWhite") room.clocks.aWhiteMs += inc;
    else if (expectedSeatKey === "aBlack") room.clocks.aBlackMs += inc;
    else if (expectedSeatKey === "bWhite") room.clocks.bWhiteMs += inc;
    else room.clocks.bBlackMs += inc;
  }

  const moverColor = sourceBoard.turn;
  if (boardId === "A") {
    room.boardA = applied.sourceBoard;
    room.boardB = applied.partnerBoard;
    room.movesA.push({
      ply: room.movesA.length + 1,
      color: moverColor,
      san: applied.san,
      transferredRole: applied.transferredRole,
    });
  } else {
    room.boardB = applied.sourceBoard;
    room.boardA = applied.partnerBoard;
    room.movesB.push({
      ply: room.movesB.length + 1,
      color: moverColor,
      san: applied.san,
      transferredRole: applied.transferredRole,
    });
  }

  if (applied.sourceBoard.isCheckmate) {
    room.status = "COMPLETED";
    room.decidedOnBoard = boardId;
    room.winnerTeam = getSeatTeam(expectedSeatKey);
    room.resultReason = `Team ${room.winnerTeam} won by checkmate on Board ${boardId}`;
  } else if (
    room.ruleset === "kingofthehill" &&
    move.kind === "normal" &&
    ["e4", "d4", "e5", "d5"].includes(move.to) &&
    ["K", "O-O", "O-O-O"].some((p) => applied.san.startsWith(p))
  ) {
    room.status = "COMPLETED";
    room.decidedOnBoard = boardId;
    room.winnerTeam = getSeatTeam(expectedSeatKey);
    room.resultReason = `Team ${room.winnerTeam} won by King of the Hill on Board ${boardId}`;
  } else if (applied.sourceBoard.isDraw) {
    room.status = "COMPLETED";
    room.decidedOnBoard = boardId;
    room.winnerTeam = "DRAW";
    room.resultReason = `Draw on Board ${boardId}`;
  }

  return { ok: true };
}

function scheduleBughouseBots(room: BughouseRoomState, io: Server): void {
  if (room.status !== "LIVE") return;
  const activeSeats: Array<{ boardId: BughouseBoardId; seat: BughouseSeatKey }> = [
    { boardId: "A", seat: room.boardA.turn === "w" ? "aWhite" : "aBlack" },
    { boardId: "B", seat: room.boardB.turn === "w" ? "bWhite" : "bBlack" },
  ];

  for (const { boardId, seat } of activeSeats) {
    const player = room.seats[seat];
    if (!player?.isBot) continue;

    setTimeout(() => {
      const live = rooms.get(room.id);
      if (!live || live.status !== "LIVE") return;
      const b = boardId === "A" ? live.boardA : live.boardB;
      const curSeat: BughouseSeatKey =
        boardId === "A" ? (b.turn === "w" ? "aWhite" : "aBlack") : b.turn === "w" ? "bWhite" : "bBlack";
      const curPlayer = live.seats[curSeat];
      if (!curPlayer?.isBot) return;

      const legal = getBughouseLegalMoves(b.fen);
      // 25% chance to drop a piece if available in pocket
      const dropEntries = (Object.entries(legal.dropDests) as Array<[BughouseDropRole, string[]]>)
        .filter(([, sqs]) => sqs.length > 0);
      if (dropEntries.length > 0 && Math.random() < 0.3) {
        const [role, sqs] = dropEntries[Math.floor(Math.random() * dropEntries.length)];
        const to = sqs[Math.floor(Math.random() * sqs.length)];
        const res = playBughouseRoomMove(live, curPlayer.playerId, boardId, {
          kind: "drop",
          role,
          to,
        });
        if (res.ok) {
          io.to(`bh:${live.id}`).emit("bh:state", live);
          scheduleBughouseBots(live, io);
          return;
        }
      }

      const normalEntries = Array.from(legal.dests.entries()).filter(([, tos]) => tos.length > 0);
      if (normalEntries.length === 0) return;
      const [from, tos] = normalEntries[Math.floor(Math.random() * normalEntries.length)];
      const to = tos[Math.floor(Math.random() * tos.length)];
      const res = playBughouseRoomMove(live, curPlayer.playerId, boardId, {
        kind: "normal",
        from,
        to,
        promotion: "q",
      });
      if (res.ok) {
        io.to(`bh:${live.id}`).emit("bh:state", live);
        scheduleBughouseBots(live, io);
      }
    }, 650);
  }
}

export async function registerBughouseRoutes(app: FastifyInstance, io: Server): Promise<void> {
  // Dual-board 1s clock ticker
  setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      if (room.status !== "LIVE") continue;
      const elapsed = now - room.clocks.lastTickAt;
      if (elapsed < 1000) continue;

      if (room.boardA.turn === "w") room.clocks.aWhiteMs = Math.max(0, room.clocks.aWhiteMs - elapsed);
      else room.clocks.aBlackMs = Math.max(0, room.clocks.aBlackMs - elapsed);

      if (room.boardB.turn === "w") room.clocks.bWhiteMs = Math.max(0, room.clocks.bWhiteMs - elapsed);
      else room.clocks.bBlackMs = Math.max(0, room.clocks.bBlackMs - elapsed);

      room.clocks.lastTickAt = now;

      if (room.clocks.aWhiteMs === 0) {
        room.status = "COMPLETED";
        room.decidedOnBoard = "A";
        room.winnerTeam = "B";
        room.resultReason = "Team B won — Board A White flagged";
      } else if (room.clocks.aBlackMs === 0) {
        room.status = "COMPLETED";
        room.decidedOnBoard = "A";
        room.winnerTeam = "A";
        room.resultReason = "Team A won — Board A Black flagged";
      } else if (room.clocks.bWhiteMs === 0) {
        room.status = "COMPLETED";
        room.decidedOnBoard = "B";
        room.winnerTeam = "A";
        room.resultReason = "Team A won — Board B White flagged";
      } else if (room.clocks.bBlackMs === 0) {
        room.status = "COMPLETED";
        room.decidedOnBoard = "B";
        room.winnerTeam = "B";
        room.resultReason = "Team B won — Board B Black flagged";
      }

      io.to(`bh:${room.id}`).emit("bh:state", room);
    }
  }, 1000);

  app.post("/api/bughouse/rooms", async (req) => {
    const auth = getAuthUser(req);
    const body = (req.body ?? {}) as {
      baseSeconds?: number;
      incrementSeconds?: number;
      ruleset?: "standard" | "kingofthehill";
      playerId?: string;
      playerName?: string;
      rating?: number;
      preferredSeat?: BughouseSeatKey;
    };

    const room = createBughouseRoom({
      baseSeconds: body.baseSeconds ?? 180,
      incrementSeconds: body.incrementSeconds ?? 0,
      ruleset: body.ruleset ?? "standard",
    });
    const pid = auth?.userId || body.playerId || `guest_${crypto.randomUUID().slice(0, 8)}`;
    const pname = auth?.username || body.playerName || "Player 7";
    const seat: BughouseSeatKey = body.preferredSeat ?? "aWhite";
    room.seats[seat] = {
      playerId: pid,
      name: deduplicateName(room, pname, pid),
      rating: body.rating ?? 1200,
      isBot: false,
    };
    return { room, assignedSeat: seat, playerId: pid };
  });

  app.post("/api/bughouse/join-code", async (req, reply) => {
    const body = (req.body ?? {}) as { code?: string };
    const code = (body.code ?? "").trim().toUpperCase();
    const roomId = codeToRoomId.get(code);
    if (!roomId) return reply.code(404).send({ error: "Bughouse room code not found." });
    const room = rooms.get(roomId);
    if (!room) return reply.code(404).send({ error: "Room expired." });
    return { roomId: room.id, room };
  });

  app.get("/api/bughouse/rooms/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const room = rooms.get(id);
    if (!room) return reply.code(404).send({ error: "Bughouse room not found." });
    return { room };
  });

  app.post("/api/bughouse/queue", async (req) => {
    const auth = getAuthUser(req);
    const body = (req.body ?? {}) as {
      playerId?: string;
      playerName?: string;
      rating?: number;
      baseSeconds?: number;
      incrementSeconds?: number;
      socketId?: string;
    };
    const playerId = auth?.userId || body.playerId || `guest_${crypto.randomUUID().slice(0, 8)}`;
    const existingIdx = bhQueue.findIndex((q) => q.playerId === playerId);
    if (existingIdx >= 0) bhQueue.splice(existingIdx, 1);

    bhQueue.push({
      playerId,
      name: auth?.username || body.playerName || "Player 7",
      rating: body.rating ?? 1200,
      baseSeconds: body.baseSeconds ?? 180,
      incrementSeconds: body.incrementSeconds ?? 0,
      socketId: body.socketId,
    });

    const compatible = bhQueue
      .filter((q) => q.baseSeconds === (body.baseSeconds ?? 180) && q.incrementSeconds === (body.incrementSeconds ?? 0))
      .sort((a, b) => a.rating - b.rating);

    if (compatible.length >= 4) {
      // Snake-balance 4 players into Team A (p0+p3) vs Team B (p1+p2)
      const [p0, p1, p2, p3] = compatible.slice(0, 4);
      for (const p of [p0, p1, p2, p3]) {
        const idx = bhQueue.findIndex((q) => q.playerId === p.playerId);
        if (idx >= 0) bhQueue.splice(idx, 1);
      }
      const room = createBughouseRoom({
        baseSeconds: p0.baseSeconds,
        incrementSeconds: p0.incrementSeconds,
      });
      room.seats.aWhite = { playerId: p0.playerId, name: p0.name, rating: p0.rating, isBot: false };
      room.seats.bBlack = { playerId: p3.playerId, name: p3.name, rating: p3.rating, isBot: false };
      room.seats.aBlack = { playerId: p1.playerId, name: p1.name, rating: p1.rating, isBot: false };
      room.seats.bWhite = { playerId: p2.playerId, name: p2.name, rating: p2.rating, isBot: false };
      room.status = "LIVE";
      room.clocks.lastTickAt = Date.now();

      for (const p of [p0, p1, p2, p3]) {
        if (p.socketId) io.to(p.socketId).emit("bh:matched", { roomId: room.id, room });
      }
      return { matched: true, roomId: room.id, room };
    }

    return { matched: false, queued: true, queueSize: bhQueue.length, playerId };
  });

  io.on("connection", (socket: Socket) => {
    socket.on("bh:join_room", ({ roomId, playerId }: { roomId: string; playerId?: string }) => {
      const room = rooms.get(roomId);
      if (!room) return;
      void socket.join(`bh:${roomId}`);
      if (playerId) {
        const mySeat = (Object.keys(room.seats) as BughouseSeatKey[]).find(
          (k) => room.seats[k]?.playerId === playerId
        );
        if (mySeat) {
          void socket.join(`bh:${roomId}:team${getSeatTeam(mySeat)}`);
        }
      }
      socket.emit("bh:state", room);
    });

    socket.on(
      "bh:claim_seat",
      ({
        roomId,
        seat,
        playerId,
        name,
        rating,
      }: {
        roomId: string;
        seat: BughouseSeatKey;
        playerId: string;
        name: string;
        rating?: number;
      }) => {
        const room = rooms.get(roomId);
        if (!room || room.status !== "WAITING") return;
        const cur = room.seats[seat];
        if (cur && !cur.isBot && cur.playerId !== playerId) return;

        (Object.keys(room.seats) as BughouseSeatKey[]).forEach((k) => {
          if (room.seats[k]?.playerId === playerId) room.seats[k] = null;
        });

        room.seats[seat] = {
          playerId,
          name: deduplicateName(room, name, playerId),
          rating: rating ?? 1200,
          isBot: false,
        };
        void socket.leave(`bh:${roomId}:teamA`);
        void socket.leave(`bh:${roomId}:teamB`);
        void socket.join(`bh:${roomId}:team${getSeatTeam(seat)}`);
        io.to(`bh:${roomId}`).emit("bh:state", room);
      }
    );

    socket.on("bh:fill_bots", ({ roomId }: { roomId: string }) => {
      const room = rooms.get(roomId);
      if (!room || room.status !== "WAITING") return;
      const names: Record<BughouseSeatKey, string> = {
        aWhite: "Bot A1 (Board A W)",
        aBlack: "Bot B1 (Board A B)",
        bBlack: "Bot A2 (Board B B)",
        bWhite: "Bot B2 (Board B W)",
      };
      (Object.keys(room.seats) as BughouseSeatKey[]).forEach((k) => {
        if (!room.seats[k]) {
          room.seats[k] = {
            playerId: `bot_${k}_${room.id}`,
            name: names[k],
            rating: 1450,
            isBot: true,
          };
        }
      });
      io.to(`bh:${roomId}`).emit("bh:state", room);
    });

    socket.on("bh:start", ({ roomId }: { roomId: string }) => {
      const room = rooms.get(roomId);
      if (!room || room.status !== "WAITING") return;
      const names: Record<BughouseSeatKey, string> = {
        aWhite: "Bot A1 (Board A W)",
        aBlack: "Bot B1 (Board A B)",
        bBlack: "Bot A2 (Board B B)",
        bWhite: "Bot B2 (Board B W)",
      };
      (Object.keys(room.seats) as BughouseSeatKey[]).forEach((k) => {
        if (!room.seats[k]) {
          room.seats[k] = {
            playerId: `bot_${k}_${room.id}`,
            name: names[k],
            rating: 1450,
            isBot: true,
          };
        }
      });
      room.status = "LIVE";
      room.clocks.lastTickAt = Date.now();
      io.to(`bh:${roomId}`).emit("bh:state", room);
      scheduleBughouseBots(room, io);
    });

    socket.on(
      "bh:move",
      ({
        roomId,
        playerId,
        boardId,
        move,
      }: {
        roomId: string;
        playerId: string;
        boardId: BughouseBoardId;
        move:
          | { kind: "normal"; from: string; to: string; promotion?: "q" | "r" | "b" | "n" }
          | { kind: "drop"; role: BughouseDropRole; to: string };
      }) => {
        const room = rooms.get(roomId);
        if (!room) return;
        const res = playBughouseRoomMove(room, playerId, boardId, move);
        if (!res.ok) {
          socket.emit("bh:error", { error: res.error });
          return;
        }
        io.to(`bh:${roomId}`).emit("bh:state", room);
        scheduleBughouseBots(room, io);
      }
    );

    socket.on(
      "bh:team_chat",
      ({
        roomId,
        team,
        sender,
        text,
      }: {
        roomId: string;
        team: "A" | "B";
        sender: string;
        text: string;
      }) => {
        if (!text.trim()) return;
        io.to(`bh:${roomId}:team${team}`).emit("bh:team_message", {
          id: crypto.randomUUID(),
          sender: sender.trim() || "Teammate",
          text: text.trim().slice(0, 180),
          timestamp: new Date().toISOString(),
        });
      }
    );

    socket.on(
      "bh:chat",
      ({ roomId, sender, text }: { roomId: string; sender: string; text: string }) => {
        const room = rooms.get(roomId);
        if (!room || !text.trim()) return;
        const msg = {
          id: crypto.randomUUID(),
          sender: sender.trim() || "Player",
          text: text.trim().slice(0, 240),
          timestamp: new Date().toISOString(),
        };
        room.publicChat.push(msg);
        io.to(`bh:${roomId}`).emit("bh:chat_message", msg);
      }
    );

    socket.on("bh:resign", ({ roomId, playerId }: { roomId: string; playerId: string }) => {
      const room = rooms.get(roomId);
      if (!room || room.status !== "LIVE") return;
      const seat = (Object.keys(room.seats) as BughouseSeatKey[]).find(
        (k) => room.seats[k]?.playerId === playerId
      );
      if (!seat) return;
      const team = getSeatTeam(seat);
      room.status = "COMPLETED";
      room.winnerTeam = team === "A" ? "B" : "A";
      room.decidedOnBoard = seat.startsWith("a") ? "A" : "B";
      room.resultReason = `Team ${room.winnerTeam} won — Team ${team} resigned`;
      io.to(`bh:${roomId}`).emit("bh:state", room);
    });

    socket.on("bh:rematch", ({ roomId }: { roomId: string }) => {
      const room = rooms.get(roomId);
      if (!room || room.status !== "COMPLETED") return;
      room.boardA = createInitialBughouseBoard();
      room.boardB = createInitialBughouseBoard();
      room.clocks = {
        aWhiteMs: room.baseSeconds * 1000,
        aBlackMs: room.baseSeconds * 1000,
        bWhiteMs: room.baseSeconds * 1000,
        bBlackMs: room.baseSeconds * 1000,
        lastTickAt: Date.now(),
      };
      room.movesA = [];
      room.movesB = [];
      room.winnerTeam = null;
      room.decidedOnBoard = null;
      room.resultReason = null;
      room.status = "LIVE";
      io.to(`bh:${roomId}`).emit("bh:state", room);
      scheduleBughouseBots(room, io);
    });

    socket.on("disconnect", () => {
      const idx = bhQueue.findIndex((q) => q.socketId === socket.id);
      if (idx >= 0) bhQueue.splice(idx, 1);
    });
  });
}
