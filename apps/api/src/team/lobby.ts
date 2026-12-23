import crypto from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Server, Socket } from "socket.io";
import { loadRating } from "../game/store.js";
import { getAuthUser, type TokenPayload } from "../lib/auth.js";
import { clampInt, createRateLimiter, str } from "../lib/http.js";
import { safeOn } from "../lib/socketSafe.js";
import { createTeamSaver, loadTeamGame } from "./store.js";

export interface TeamSeatPlayer {
  /** Public id: the account id, or a hash of a guest's private id. Never the private id itself. */
  playerId: string;
  name: string;
  rating: number;
  isBot: boolean;
}

export interface ChatMessage {
  id: string;
  sender: string;
  text: string;
  timestamp: string;
}

interface TeamRoom<Seat extends string> {
  id: string;
  inviteCode: string;
  status: "WAITING" | "LIVE" | "COMPLETED";
  baseSeconds: number;
  incrementSeconds: number;
  seats: Record<Seat, TeamSeatPlayer | null>;
}

export interface QueuePlayer {
  playerId: string;
  name: string;
  rating: number;
  baseSeconds: number;
  incrementSeconds: number;
  socketId: string;
  extra: Record<string, unknown>;
}

export interface TeamGame<Seat extends string, R extends TeamRoom<Seat>> {
  prefix: "bh" | "hb";
  path: "bughouse" | "hand-brain";
  label: string;
  seats: readonly Seat[];
  botNames: Record<Seat, string>;
  defaults: { baseSeconds: number; incrementSeconds: number };
  teamOf(seat: Seat): string;
  create(body: Record<string, unknown>, tc: { baseSeconds: number; incrementSeconds: number }): R;
  chat(room: R): ChatMessage[];
  /** Restarts the clocks from now without charging anyone. */
  resetClock(room: R, now: number): void;
  /** Charges elapsed time, ends the match on a flag, and applies any time-based phase change. */
  charge(room: R, now: number): void;
  /** Milliseconds until `charge` would next change something other than the clock itself. */
  msToDeadline(room: R): number;
  resign(room: R, seat: Seat): void;
  reset(room: R, payload: Record<string, unknown>): void;
  /** One entry per bot that can act now. `key` changes when the position does. */
  botTurns(room: R): Array<{ key: string; delayMs: number; run: () => boolean }>;
  /** Takes four compatible players off the front of the queue, or returns null. */
  match(queue: QueuePlayer[]): Array<{ player: QueuePlayer; seat: Seat }> | null;
}

export type SeatAction<Seat extends string, R> = (
  room: R,
  seat: Seat,
  player: TeamSeatPlayer,
  payload: Record<string, unknown>
) => { ok: true } | { ok: false; error: string };

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const newTeamCode = () =>
  Array.from({ length: 6 }, () => CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]).join("");

const guestPublicId = (secret: string) =>
  `g_${crypto.createHash("sha256").update(`chess7:${secret}`).digest("hex").slice(0, 20)}`;

export function registerTeamGame<Seat extends string, R extends TeamRoom<Seat>>(
  app: FastifyInstance,
  io: Server,
  game: TeamGame<Seat, R>,
  actions: Record<string, SeatAction<Seat, R>>
): void {
  const { prefix } = game;
  const rooms = new Map<string, R>();
  const codes = new Map<string, string>();
  const queue: QueuePlayer[] = [];
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const botTimers = new Map<string, Map<string, ReturnType<typeof setTimeout>>>();
  const lastActive = new Map<string, number>();
  const paused = new Set<string>();
  const save = createTeamSaver(game.path);
  const createLimiter = createRateLimiter(30, 10 * 60_000);
  const chatLimiter = createRateLimiter(8, 10_000);

  const channel = (id: string) => `${prefix}:${id}`;
  const seatOf = (room: R, pid: string) => game.seats.find((s) => room.seats[s]?.playerId === pid) ?? null;

  // ---------------------------------------------------------------- identity

  interface Who {
    pid: string;
    /** What this client calls itself; echoed back to it alone so it can find its own seat. */
    self: string;
    name: string;
    userId: string | null;
  }

  function identify(auth: TokenPayload | null, rawId: unknown, rawName: unknown): Who {
    if (auth) return { pid: auth.userId, self: auth.userId, name: auth.username, userId: auth.userId };
    const self = str(rawId, 80) || `guest_${crypto.randomUUID()}`;
    return { pid: guestPublicId(self), self, name: str(rawName, 24) || "Player 7", userId: null };
  }

  /** Socket identity. Guests identify themselves once and the connection remembers it. */
  function who(socket: Socket, p: Record<string, unknown>): Who | null {
    const auth = (socket.data.user ?? null) as TokenPayload | null;
    if (!auth && !str(p.playerId, 80)) return (socket.data.teamGuest as Who | undefined) ?? null;
    const me = identify(auth, p.playerId, p.name ?? p.sender);
    if (!auth) socket.data.teamGuest = me;
    return me;
  }

  function viewFor(room: R, me: Who | null): R {
    if (!me || me.self === me.pid) return room;
    const seat = seatOf(room, me.pid);
    return seat
      ? { ...room, seats: { ...room.seats, [seat]: { ...room.seats[seat]!, playerId: me.self } } }
      : room;
  }

  function broadcast(room: R) {
    for (const sid of io.sockets.adapter.rooms.get(channel(room.id)) ?? []) {
      const s = io.sockets.sockets.get(sid);
      const me = s?.data.user ? null : ((s?.data.teamGuest as Who | undefined) ?? null);
      s?.emit(`${prefix}:state`, viewFor(room, me));
    }
  }

  // ---------------------------------------------------------------- rooms

  function track(room: R): R {
    rooms.set(room.id, room);
    codes.set(room.inviteCode, room.id);
    lastActive.set(room.id, Date.now());
    return room;
  }

  function create(body: Record<string, unknown>): R {
    const room = game.create(body, {
      baseSeconds: clampInt(body.baseSeconds, 30, 3600, game.defaults.baseSeconds),
      incrementSeconds: clampInt(body.incrementSeconds, 0, 60, game.defaults.incrementSeconds),
    });
    while (codes.has(room.inviteCode)) room.inviteCode = newTeamCode();
    return track(room);
  }

  async function find(by: { id?: string; code?: string }): Promise<R | null> {
    const id = by.id ?? codes.get(by.code ?? "");
    const cached = id ? rooms.get(id) : undefined;
    if (cached) return cached;
    const stored = (await loadTeamGame(by, game.path)) as R | null;
    if (!stored) return null;
    const again = rooms.get(stored.id);
    if (again) return again;
    // Back from a restart: the clocks stay stopped until one of the players returns.
    if (stored.status === "LIVE") paused.add(stored.id);
    return track(stored);
  }

  /** Call after any change: tells everyone, saves, and schedules the next flag and bot turns. */
  function changed(room: R) {
    lastActive.set(room.id, Date.now());
    broadcast(room);
    void save(room);
    schedule(room);
  }

  function schedule(room: R) {
    clearTimeout(timers.get(room.id));
    timers.delete(room.id);
    const bots = botTimers.get(room.id) ?? new Map<string, ReturnType<typeof setTimeout>>();
    botTimers.set(room.id, bots);
    const live = room.status === "LIVE" && !paused.has(room.id);
    const turns = live ? game.botTurns(room) : [];
    const wanted = new Set(turns.map((t) => t.key));
    for (const [key, t] of bots) {
      if (wanted.has(key)) continue;
      clearTimeout(t);
      bots.delete(key);
    }
    if (!live) return;

    timers.set(
      room.id,
      setTimeout(() => {
        if (room.status !== "LIVE") return;
        game.charge(room, Date.now());
        changed(room);
      }, Math.max(20, game.msToDeadline(room) + 20))
    );
    for (const turn of turns) {
      // One pending timer per bot turn, however many other events happen meanwhile.
      if (bots.has(turn.key)) continue;
      bots.set(
        turn.key,
        setTimeout(() => {
          bots.delete(turn.key);
          if (room.status !== "LIVE" || paused.has(room.id)) return;
          try {
            game.charge(room, Date.now());
            if (room.status === "LIVE") turn.run();
          } catch (err) {
            console.error(`[${game.path}] bot failed:`, err);
          }
          changed(room);
        }, turn.delayMs)
      );
    }
  }

  function uniqueName(room: R, desired: string, pid: string): string {
    const taken = new Set(
      game.seats.flatMap((s) => {
        const p = room.seats[s];
        return p && p.playerId !== pid ? [p.name.toLowerCase()] : [];
      })
    );
    let name = desired;
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${desired} (${n})`;
    return name;
  }

  function sit(room: R, seat: Seat, me: Who, rating: number) {
    for (const s of game.seats) if (room.seats[s]?.playerId === me.pid) room.seats[s] = null;
    room.seats[seat] = { playerId: me.pid, name: uniqueName(room, me.name, me.pid), rating, isBot: false };
  }

  function fillBots(room: R, replace: (p: TeamSeatPlayer) => boolean = () => false) {
    for (const s of game.seats) {
      const p = room.seats[s];
      if (p && !replace(p)) continue;
      room.seats[s] = { playerId: `bot_${s}_${room.id}`, name: game.botNames[s], rating: 1450, isBot: true };
    }
  }

  function start(room: R) {
    room.status = "LIVE";
    game.resetClock(room, Date.now());
    changed(room);
  }

  /** Is this player connected to the room right now? */
  function present(room: R, pid: string): boolean {
    for (const sid of io.sockets.adapter.rooms.get(channel(room.id)) ?? []) {
      const d = io.sockets.sockets.get(sid)?.data;
      const id = (d?.user as TokenPayload | undefined)?.userId ?? (d?.teamGuest as Who | undefined)?.pid;
      if (id === pid) return true;
    }
    return false;
  }

  const ratingOf = (me: Who) =>
    me.userId ? loadRating(me.userId, "BLITZ").catch(() => 1200) : Promise.resolve(1200);

  function joinTeamChannel(socket: Socket, room: R, seat: Seat | null) {
    for (const s of game.seats) void socket.leave(`${channel(room.id)}:team${game.teamOf(s)}`);
    if (seat) void socket.join(`${channel(room.id)}:team${game.teamOf(seat)}`);
  }

  // ---------------------------------------------------------------- HTTP

  const bodyOf = (req: FastifyRequest) => (req.body ?? {}) as Record<string, unknown>;

  app.post(`/api/${game.path}/rooms`, async (req, reply) => {
    const body = bodyOf(req);
    const me = identify(getAuthUser(req), body.playerId, body.playerName);
    if (!createLimiter.allow(me.pid)) {
      return reply.code(429).send({ error: "Too many rooms created. Please wait a few minutes." });
    }
    const room = create(body);
    const seat = game.seats.includes(body.preferredSeat as Seat) ? (body.preferredSeat as Seat) : game.seats[0]!;
    sit(room, seat, me, await ratingOf(me));
    void save(room);
    return { room: viewFor(room, me), assignedSeat: seat, playerId: me.self };
  });

  app.post(`/api/${game.path}/join-code`, async (req, reply) => {
    const code = str(bodyOf(req).code, 12).toUpperCase();
    const room = code ? await find({ code }) : null;
    if (!room) return reply.code(404).send({ error: `${game.label} room code not found.` });
    return { roomId: room.id, room };
  });

  app.get(`/api/${game.path}/rooms/:id`, async (req, reply) => {
    const room = await find({ id: (req.params as { id: string }).id });
    if (!room) return reply.code(404).send({ error: `${game.label} room not found.` });
    return { room };
  });

  const dequeue = (match: (q: QueuePlayer) => boolean) => {
    for (let i = queue.length - 1; i >= 0; i--) if (match(queue[i]!)) queue.splice(i, 1);
  };

  app.post(`/api/${game.path}/queue`, async (req, reply) => {
    const body = bodyOf(req);
    const me = identify(getAuthUser(req), body.playerId, body.playerName);
    const rating = await ratingOf(me);
    const socketId = str(body.socketId, 60);
    // Without a live connection there is no way to tell this player that a match was found.
    if (!io.sockets.sockets.has(socketId)) {
      return reply.code(409).send({ error: "Still connecting to the game server. Please try again in a moment." });
    }
    dequeue((q) => q.playerId === me.pid || !io.sockets.sockets.has(q.socketId));
    queue.push({
      playerId: me.pid,
      name: me.name,
      rating,
      baseSeconds: clampInt(body.baseSeconds, 30, 3600, game.defaults.baseSeconds),
      incrementSeconds: clampInt(body.incrementSeconds, 0, 60, game.defaults.incrementSeconds),
      socketId,
      extra: { preferredRole: body.preferredRole },
    });

    const groups = new Map<string, QueuePlayer[]>();
    for (const q of queue) {
      const key = `${q.baseSeconds}+${q.incrementSeconds}`;
      groups.set(key, [...(groups.get(key) ?? []), q]);
    }
    for (const group of groups.values()) {
      const matched = group.length >= 4 ? game.match(group) : null;
      if (!matched) continue;
      const ids = new Set(matched.map((m) => m.player.playerId));
      dequeue((q) => ids.has(q.playerId));
      const room = create({
        baseSeconds: group[0]!.baseSeconds,
        incrementSeconds: group[0]!.incrementSeconds,
      });
      for (const { player, seat } of matched) {
        room.seats[seat] = {
          playerId: player.playerId,
          name: uniqueName(room, player.name, player.playerId),
          rating: player.rating,
          isBot: false,
        };
      }
      start(room);
      for (const { player, seat } of matched) {
        io.to(player.socketId).emit(`${prefix}:matched`, { roomId: room.id, seat });
      }
      const mine = matched.find((m) => m.player.playerId === me.pid);
      if (mine) return { matched: true, roomId: room.id, seat: mine.seat };
    }
    return { matched: false, queued: true, queueSize: queue.length, playerId: me.self };
  });

  app.post(`/api/${game.path}/queue/leave`, async (req) => {
    const me = identify(getAuthUser(req), bodyOf(req).playerId, null);
    dequeue((q) => q.playerId === me.pid);
    return { ok: true };
  });

  // ---------------------------------------------------------------- sockets

  io.on("connection", (socket: Socket) => {
    type Payload = Record<string, unknown>;
    const fail = (error: string) => socket.emit(`${prefix}:error`, { error });

    /** Registers an event for someone in a room. `seat` is null for spectators. */
    const on = (
      event: string,
      handler: (room: R, seat: Seat | null, me: Who, p: Payload) => void | Promise<void>
    ) =>
      safeOn<Payload>(socket, `${prefix}:${event}`, async (p) => {
        const room = rooms.get(str(p.roomId, 40));
        const me = who(socket, p);
        if (!room || !me) return;
        await handler(room, seatOf(room, me.pid), me, p);
      });
    const onSeated = (event: string, handler: (room: R, seat: Seat, me: Who, p: Payload) => void) =>
      on(event, (room, seat, me, p) => {
        if (!seat) fail("Only seated players can do that.");
        else handler(room, seat, me, p);
      });

    safeOn<Payload>(socket, `${prefix}:join_room`, async (p) => {
      const room = await find({ id: str(p.roomId, 40) });
      if (!room) {
        socket.emit(`${prefix}:not_found`, { roomId: p.roomId });
        return;
      }
      const me = who(socket, p);
      void socket.join(channel(room.id));
      const seat = me ? seatOf(room, me.pid) : null;
      joinTeamChannel(socket, room, seat);
      if (seat && paused.delete(room.id)) game.resetClock(room, Date.now());
      if (room.status === "LIVE" && !paused.has(room.id)) {
        game.charge(room, Date.now());
        schedule(room);
      }
      socket.emit(`${prefix}:state`, viewFor(room, me));
    });

    // Navigating inside the website keeps the connection, so the client says when it leaves.
    safeOn<Payload>(socket, `${prefix}:leave_room`, (p) => {
      const id = str(p.roomId, 40);
      void socket.leave(channel(id));
      for (const s of game.seats) void socket.leave(`${channel(id)}:team${game.teamOf(s)}`);
    });

    on("claim_seat", async (room, _seat, me, p) => {
      const target = p.seat as Seat;
      if (room.status !== "WAITING" || !game.seats.includes(target)) return;
      const rating = await ratingOf(me);
      if ((room.status as string) !== "WAITING") return;
      const cur = room.seats[target];
      const settled = Date.now() - (lastActive.get(room.id) ?? 0) > 20_000;
      if (cur && !cur.isBot && cur.playerId !== me.pid && (present(room, cur.playerId) || !settled)) {
        fail("That seat is taken.");
        return;
      }
      sit(room, target, me, rating);
      joinTeamChannel(socket, room, target);
      changed(room);
    });

    onSeated("leave_seat", (room, seat) => {
      if (room.status !== "WAITING") return;
      room.seats[seat] = null;
      joinTeamChannel(socket, room, null);
      changed(room);
    });

    onSeated("fill_bots", (room) => {
      if (room.status !== "WAITING") return;
      fillBots(room);
      changed(room);
    });

    onSeated("start", (room) => {
      if (room.status !== "WAITING") return;
      fillBots(room);
      start(room);
    });

    onSeated("rematch", (room, _seat, _me, p) => {
      if (room.status !== "COMPLETED") return;
      // Someone who already left would only lose on time, so a bot takes the empty chair.
      fillBots(room, (pl) => !pl.isBot && !present(room, pl.playerId));
      game.reset(room, p);
      start(room);
    });

    onSeated("resign", (room, seat) => {
      if (room.status !== "LIVE") return;
      game.charge(room, Date.now());
      if ((room.status as string) === "LIVE") game.resign(room, seat);
      changed(room);
    });

    const say = (room: R, seat: Seat | null, me: Who, p: Payload): ChatMessage | null => {
      const text = str(p.text, 240);
      if (!text || !chatLimiter.allow(socket.id)) return null;
      return {
        id: crypto.randomUUID(),
        sender: seat ? room.seats[seat]!.name : `${me.name} (Spectator)`,
        text,
        timestamp: new Date().toISOString(),
      };
    };
    on("chat", (room, seat, me, p) => {
      const msg = say(room, seat, me, p);
      if (!msg) return;
      const log = game.chat(room);
      log.push(msg);
      if (log.length > 100) log.shift();
      io.to(channel(room.id)).emit(`${prefix}:chat_message`, msg);
    });
    onSeated("team_chat", (room, seat, me, p) => {
      const msg = say(room, seat, me, p);
      if (msg) io.to(`${channel(room.id)}:team${game.teamOf(seat)}`).emit(`${prefix}:team_message`, msg);
    });

    for (const [event, action] of Object.entries(actions)) {
      onSeated(event, (room, seat, _me, p) => {
        const wasLive = room.status === "LIVE";
        if (wasLive) game.charge(room, Date.now());
        // A move that arrives after the flag fell only shows the finished game.
        const ended = wasLive && room.status !== "LIVE";
        const res = ended ? { ok: true as const } : action(room, seat, room.seats[seat]!, p);
        if (!res.ok) {
          fail(res.error);
          socket.emit(`${prefix}:state`, viewFor(room, who(socket, {})));
          if (wasLive) schedule(room);
          return;
        }
        changed(room);
      });
    }

    socket.on("disconnect", () => dequeue((q) => q.socketId === socket.id));
  });

  // Clients count down on their own; this only corrects drift and clears out abandoned rooms.
  const tick = setInterval(() => {
    const now = Date.now();
    for (const [id, room] of rooms) {
      const watched = (io.sockets.adapter.rooms.get(channel(id))?.size ?? 0) > 0;
      if (room.status === "LIVE" && !paused.has(id)) {
        if (!watched) continue;
        game.charge(room, now);
        if ((room.status as string) === "LIVE") broadcast(room);
        else changed(room);
      } else if (watched) {
        lastActive.set(id, now);
      } else if (now - (lastActive.get(id) ?? 0) > 30 * 60_000) {
        clearTimeout(timers.get(id));
        rooms.delete(id);
        codes.delete(room.inviteCode);
        for (const m of [timers, botTimers, lastActive]) m.delete(id);
        paused.delete(id);
      }
    }
  }, 5000);
  tick.unref();
}
