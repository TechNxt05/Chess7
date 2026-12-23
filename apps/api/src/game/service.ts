import crypto from "node:crypto";
import type { Server, Socket } from "socket.io";
import {
  applyVariantMove,
  createInitialGameState,
  hasWinningMaterial,
  isPlayableFen,
  undoLastMove,
  VARIANT_META,
  type Chess7DropRole,
  type Chess7GameState,
  type ChessVariant,
} from "@chess7/chess-engine";
import type { TokenPayload } from "../lib/auth.js";
import { clampInt, createRateLimiter, isUuid, str } from "../lib/http.js";
import { safeOn } from "../lib/socketSafe.js";
import type { Presence } from "../presence.js";
import {
  loadGameRow,
  loadRating,
  loadRecentLiveRows,
  ratingCategory,
  saveRoom,
  splitStoredState,
} from "./store.js";
import type { Color, LiveGameRoom, Role } from "./types.js";

export const WAITING_NAME = "Waiting for opponent...";

const envMs = (key: string, fallback: number) => Number(process.env[key]) || fallback;
/** How long a player may be gone before the opponent wins. */
export const DISCONNECT_GRACE_MS = envMs("GAME_DISCONNECT_GRACE_MS", 60_000);
/** How long White has for the first move (tournament games get twice as long). */
export const FIRST_MOVE_MS = envMs("GAME_FIRST_MOVE_MS", 60_000);
/** How long a game waits for its players after a server restart. */
const RESTORE_WAIT_MS = 5 * 60_000;

const other = (c: Color): Color => (c === "w" ? "b" : "w");

export interface SeatInput {
  id?: string | null;
  guestId?: string | null;
  name: string;
  rating?: number;
}

export interface GameSettings {
  variant: ChessVariant;
  baseSeconds: number;
  incrementSeconds: number;
  isArmageddon: boolean;
  liveAnalysisEnabled: boolean;
  allowTakeback: boolean;
  initialFen?: string;
}

/** Validates client-supplied settings. Returns an error message for the ones we cannot fix up. */
export function parseSettings(raw: Record<string, unknown>): GameSettings | { error: string } {
  const variant = (raw.variant ?? "standard") as ChessVariant;
  if (typeof variant !== "string" || !Object.hasOwn(VARIANT_META, variant)) {
    return { error: "Unknown chess variant" };
  }
  const initialFen = str(raw.initialFen, 200) || undefined;
  if (initialFen && !isPlayableFen(variant, initialFen)) {
    return { error: `That starting position is not playable in ${VARIANT_META[variant].label}` };
  }
  return {
    variant,
    baseSeconds: clampInt(raw.baseSeconds, 10, 3 * 3600, 300),
    incrementSeconds: clampInt(raw.incrementSeconds, 0, 180, 2),
    isArmageddon: Boolean(raw.isArmageddon),
    liveAnalysisEnabled: Boolean(raw.liveAnalysisEnabled),
    allowTakeback: Boolean(raw.allowTakeback),
    initialFen,
  };
}

/** The state as of now: the running clock has the current think time already deducted. */
export function publicState(room: LiveGameRoom, now = Date.now()): Chess7GameState {
  const s = room.state;
  if (s.status !== "LIVE" || s.moves.length === 0 || room.parked) return s;
  const elapsed = Math.max(0, now - room.lastMoveAt);
  return s.turn === "w"
    ? { ...s, whiteTimeMs: Math.max(0, s.whiteTimeMs - elapsed) }
    : { ...s, blackTimeMs: Math.max(0, s.blackTimeMs - elapsed) };
}

export type GameService = ReturnType<typeof createGameService>;

export function createGameService(io: Server, presence: Presence) {
  const rooms = new Map<string, LiveGameRoom>();
  const loading = new Map<string, Promise<LiveGameRoom | null>>();
  const finishedListeners: Array<(room: LiveGameRoom) => void | Promise<void>> = [];
  const channel = (room: LiveGameRoom) => `game:${room.state.id}`;

  // ---------------------------------------------------------------- broadcasting

  function statePayload(room: LiveGameRoom) {
    const now = Date.now();
    return {
      state: publicState(room, now),
      drawOfferFrom: room.drawOfferFrom,
      takebackFrom: room.takebackFrom,
      rematchFrom: room.rematchFrom,
      rematchGameId: room.rematchGameId,
      ratingChange: room.ratingChange,
      isRated: room.isRated && Boolean(room.whiteId && room.blackId),
      tournamentId: room.tournamentId,
      firstMoveMsLeft: room.firstMoveDeadline ? Math.max(0, room.firstMoveDeadline - now) : null,
      /** Clocks are paused until a player returns after a server restart. */
      paused: Boolean(room.parked),
    };
  }

  function networkPayload(room: LiveGameRoom) {
    const view = (c: Color) => {
      const n = room.network[c];
      return {
        connected: n.sockets.size > 0,
        latencyMs: n.latencyMs,
        disconnectedAt: n.disconnectedAt,
        graceMsLeft:
          n.disconnectedAt === null
            ? null
            : Math.max(0, DISCONNECT_GRACE_MS - (Date.now() - n.disconnectedAt)),
      };
    };
    return { w: view("w"), b: view("b") };
  }

  const broadcastState = (room: LiveGameRoom) =>
    io.to(channel(room)).emit("game:state", statePayload(room));
  const broadcastNetwork = (room: LiveGameRoom) =>
    io.to(channel(room)).emit("game:network", networkPayload(room));

  function save(room: LiveGameRoom) {
    return saveRoom(room, (change) => {
      room.ratingChange = change;
      io.to(channel(room)).emit("game:ratings", change);
    });
  }

  // ---------------------------------------------------------------- lifecycle

  function clearTimers(room: LiveGameRoom) {
    for (const t of Object.values(room.timers)) clearTimeout(t);
    room.timers = {};
    room.firstMoveDeadline = null;
  }

  function finish(
    room: LiveGameRoom,
    end: Pick<Chess7GameState, "result" | "resultReason"> & Partial<Chess7GameState>
  ) {
    if (room.state.status !== "LIVE" && room.state.status !== "WAITING") return;
    room.state = { ...publicState(room), status: "COMPLETED", ...end };
    concluded(room);
  }

  function abort(room: LiveGameRoom, reason: string) {
    if (room.state.status !== "LIVE" && room.state.status !== "WAITING") return;
    room.state = { ...publicState(room), status: "ABORTED", result: "*", resultReason: reason };
    concluded(room);
  }

  /** Shared tail for every way a game can end. */
  function concluded(room: LiveGameRoom) {
    clearTimers(room);
    room.parked = null;
    room.drawOfferFrom = null;
    room.takebackFrom = null;
    broadcastState(room);
    presence.setGame(room.whiteId);
    presence.setGame(room.blackId);
    void save(room);
    for (const fn of finishedListeners) {
      Promise.resolve()
        .then(() => fn(room))
        .catch((err) => console.error("[games] finished listener failed:", err));
    }
  }

  const nameOf = (room: LiveGameRoom, c: Color) =>
    c === "w" ? room.state.whiteName : room.state.blackName;
  const lossFor = (c: Color): "0-1" | "1-0" => (c === "w" ? "0-1" : "1-0");

  function flag(room: LiveGameRoom, loser: Color) {
    const clocks = loser === "w" ? { whiteTimeMs: 0 } : { blackTimeMs: 0 };
    if (!hasWinningMaterial(room.state.variant, room.state.fen, other(loser))) {
      finish(room, {
        ...clocks,
        isDraw: true,
        result: room.state.isArmageddon ? "0-1" : "1/2-1/2",
        resultReason: `${nameOf(room, loser)} ran out of time, but ${nameOf(room, other(loser))} cannot checkmate`,
      });
      return;
    }
    finish(room, {
      ...clocks,
      result: lossFor(loser),
      resultReason: `${nameOf(room, loser)} ran out of time`,
    });
  }

  /** The server owns the clock: this fires even when neither player is connected. */
  function armClock(room: LiveGameRoom) {
    clearTimeout(room.timers.clock);
    room.firstMoveDeadline = null;
    if (room.state.status !== "LIVE" || room.parked) return;
    const turn = room.state.turn;
    if (room.state.moves.length === 0) {
      const ms = FIRST_MOVE_MS * (room.tournamentId ? 2 : 1);
      room.firstMoveDeadline = Date.now() + ms;
      room.timers.clock = setTimeout(() => {
        const reason = `${nameOf(room, turn)} did not make the first move`;
        if (room.tournamentId) finish(room, { result: lossFor(turn), resultReason: reason });
        else abort(room, `Game aborted: ${reason}`);
      }, ms);
      return;
    }
    const s = publicState(room);
    const left = turn === "w" ? s.whiteTimeMs : s.blackTimeMs;
    room.timers.clock = setTimeout(() => {
      if (room.state.status === "LIVE" && room.state.turn === turn) flag(room, turn);
    }, left + 20);
  }

  function armAbandon(room: LiveGameRoom, c: Color) {
    clearTimeout(room.timers[c]);
    const since = room.network[c].disconnectedAt;
    if (room.state.status !== "LIVE" || room.parked || since === null) return;
    room.timers[c] = setTimeout(() => {
      if (room.state.status !== "LIVE" || room.network[c].sockets.size > 0) return;
      // With both players gone nobody has earned a win yet; the running clock decides instead.
      if (room.network[other(c)].sockets.size === 0) return;
      if (room.state.moves.length < 2 && !room.tournamentId) {
        abort(room, `Game aborted: ${nameOf(room, c)} left`);
      } else {
        finish(room, { result: lossFor(c), resultReason: `${nameOf(room, c)} left the game` });
      }
    }, Math.max(3000, DISCONNECT_GRACE_MS - (Date.now() - since)));
  }

  function goLive(room: LiveGameRoom) {
    room.lastMoveAt = Date.now();
    presence.setGame(room.whiteId, room.state.id);
    presence.setGame(room.blackId, room.state.id);
    armClock(room);
  }

  function newRoom(
    state: Chess7GameState,
    seats: { white: SeatInput | null; black: SeatInput | null },
    extra: Partial<LiveGameRoom> = {}
  ): LiveGameRoom {
    const net = () => ({ sockets: new Set<string>(), latencyMs: 60, disconnectedAt: null });
    return {
      state,
      whiteId: seats.white?.id ?? null,
      blackId: seats.black?.id ?? null,
      whiteGuestId: seats.white?.guestId ?? null,
      blackGuestId: seats.black?.guestId ?? null,
      isRated: true,
      tournamentId: null,
      inviteCode: null,
      lastMoveAt: Date.now(),
      createdAt: Date.now(),
      spectators: new Set(),
      chat: [],
      drawOfferFrom: null,
      takebackFrom: null,
      rematchFrom: null,
      rematchGameId: null,
      ratingChange: null,
      network: { w: net(), b: net() },
      timers: {},
      firstMoveDeadline: null,
      parked: null,
      dirty: false,
      saving: null,
      ...extra,
    };
  }

  /** Creates a game. With both seats filled it starts at once, otherwise it waits for a joiner. */
  function createGame(
    settings: GameSettings,
    seats: { white: SeatInput | null; black: SeatInput | null },
    extra: { inviteCode?: string | null; tournamentId?: string | null } = {}
  ): LiveGameRoom {
    let id = crypto.randomBytes(4).toString("hex");
    while (rooms.has(id)) id = crypto.randomBytes(4).toString("hex");
    const live = Boolean(seats.white && seats.black);
    const state = createInitialGameState({
      id,
      ...settings,
      whiteName: seats.white?.name ?? WAITING_NAME,
      blackName: seats.black?.name ?? WAITING_NAME,
      whiteRating: seats.white?.rating,
      blackRating: seats.black?.rating,
    });
    state.status = live ? "LIVE" : "WAITING";
    const room = newRoom(state, seats, {
      inviteCode: extra.inviteCode ?? null,
      tournamentId: extra.tournamentId ?? null,
      // Engine help or a hand-picked position would make the rating meaningless.
      isRated: !settings.initialFen && !settings.liveAnalysisEnabled,
    });
    rooms.set(id, room);
    if (live) goLive(room);
    void save(room);
    return room;
  }

  const newInviteCode = () => crypto.randomBytes(4).toString("hex").toUpperCase().slice(0, 6);

  // ---------------------------------------------------------------- loading

  function roomFromRow(row: NonNullable<Awaited<ReturnType<typeof loadGameRow>>>): LiveGameRoom | null {
    const { state, meta } = splitStoredState(row.stateJson);
    if (!state?.fen) return null;
    const room = newRoom(
      state,
      {
        white: { id: row.whiteId, guestId: meta.whiteGuestId, name: row.whiteName },
        black: { id: row.blackId, guestId: meta.blackGuestId, name: row.blackName },
      },
      {
        inviteCode: row.inviteCode,
        isRated: meta.isRated ?? row.isRated,
        tournamentId: meta.tournamentId ?? null,
        createdAt: row.createdAt.getTime(),
      }
    );
    if (state.status === "LIVE") {
      room.parked = { updatedAt: row.updatedAt.getTime() };
      armRestore(room);
    }
    return room;
  }

  /** Ends a restored game if no player comes back, unless another server instance moved it on. */
  function armRestore(room: LiveGameRoom) {
    clearTimeout(room.timers.restore);
    room.timers.restore = setTimeout(() => {
      void (async () => {
        if (!room.parked) return;
        const row = await loadGameRow(room.state.id);
        if (!room.parked) return;
        if (row && row.updatedAt.getTime() !== room.parked.updatedAt) {
          rooms.delete(room.state.id);
          return;
        }
        abort(room, "Game aborted: nobody returned after a server restart");
      })().catch(() => armRestore(room));
    }, RESTORE_WAIT_MS);
  }

  /** Finds a room in memory or restores it from the database (concurrent callers share one load). */
  function getRoom(id: string): Promise<LiveGameRoom | null> {
    const cached = rooms.get(id);
    if (cached) return Promise.resolve(cached);
    const pending = loading.get(id);
    if (pending) return pending;
    const p = (async () => {
      const row = await loadGameRow(id);
      const room = row ? roomFromRow(row) : null;
      if (room) rooms.set(id, room);
      return room;
    })().finally(() => loading.delete(id));
    loading.set(id, p);
    return p;
  }

  /** A player is back: resume from the newest saved position, without charging the downtime. */
  async function unpark(room: LiveGameRoom) {
    if (!room.parked) return;
    const row = await loadGameRow(room.state.id).catch(() => null);
    if (!room.parked) return;
    const latest = row ? splitStoredState(row.stateJson).state : null;
    if (latest?.fen) room.state = latest;
    room.parked = null;
    clearTimeout(room.timers.restore);
    if (room.state.status !== "LIVE") return;
    const now = Date.now();
    for (const c of ["w", "b"] as const) {
      if (room.network[c].sockets.size === 0) room.network[c].disconnectedAt = now;
      armAbandon(room, c);
    }
    goLive(room);
  }

  async function restoreLiveGames() {
    const rows = await loadRecentLiveRows(12);
    for (const row of rows) {
      if (rooms.has(row.id)) continue;
      const room = roomFromRow(row);
      if (room) rooms.set(row.id, room);
    }
    return rows.length;
  }

  // ---------------------------------------------------------------- seats

  type Roles = Map<string, Role>;
  const rolesOf = (socket: Socket) => (socket.data.gameRoles ??= new Map()) as Roles;

  /** The room and colour this socket is seated at. Null for strangers and spectators. */
  function seated(socket: Socket, gameId: unknown): { room: LiveGameRoom; color: Color } | null {
    if (typeof gameId !== "string") return null;
    const room = rooms.get(gameId);
    const role = rolesOf(socket).get(gameId);
    return room && (role === "w" || role === "b") ? { room, color: role } : null;
  }

  function seat(socket: Socket, room: LiveGameRoom, color: Color) {
    rolesOf(socket).set(room.state.id, color);
    room.spectators.delete(socket.id);
    const net = room.network[color];
    net.sockets.add(socket.id);
    net.disconnectedAt = null;
    clearTimeout(room.timers[color]);
    // The opponent may have been away the whole time: start their countdown now.
    if (room.network[other(color)].disconnectedAt !== null) armAbandon(room, other(color));
  }

  function unseat(socket: Socket, room: LiveGameRoom) {
    const role = rolesOf(socket).get(room.state.id);
    rolesOf(socket).delete(room.state.id);
    void socket.leave(channel(room));
    if (role === "spectator") {
      room.spectators.delete(socket.id);
      io.to(channel(room)).emit("game:spectator_count", { count: room.spectators.size });
    } else if (role) {
      const net = room.network[role];
      net.sockets.delete(socket.id);
      if (net.sockets.size > 0) return;
      net.disconnectedAt = Date.now();
      armAbandon(room, role);
      broadcastNetwork(room);
    }
  }

  function uniqueNames(host: string, joiner: string): [string, string] {
    if (host.toLowerCase() !== joiner.toLowerCase()) return [host, joiner];
    return joiner === "Player 7" || joiner === "Player" ? ["Player 1", "Player 2"] : [host, `${joiner} (2)`];
  }

  /** Decides which seat a socket may take. Identity comes from the login token or the guest secret. */
  function claimSeat(
    room: LiveGameRoom,
    socket: Socket,
    who: { userId: string | null; guestId: string | null; name: string }
  ): Role {
    const { userId, guestId, name } = who;
    const current = rolesOf(socket).get(room.state.id);
    if (current === "w" || current === "b") return current;
    for (const c of ["w", "b"] as const) {
      const [id, gid] = c === "w" ? [room.whiteId, room.whiteGuestId] : [room.blackId, room.blackGuestId];
      if (userId && id === userId) return c;
      if (!id && guestId && gid === guestId) return c;
    }

    const bind = (c: Color) => {
      const guest = userId ? null : guestId ?? `sock:${socket.id}`;
      if (c === "w") [room.whiteId, room.whiteGuestId] = [userId, guest];
      else [room.blackId, room.blackGuestId] = [userId, guest];
    };
    // Older apps create guest games without a guest id. Such a seat has no owner on record yet, so
    // the first visitor using the creator's name may claim it once.
    for (const c of ["w", "b"] as const) {
      const [id, gid] = c === "w" ? [room.whiteId, room.whiteGuestId] : [room.blackId, room.blackGuestId];
      const unowned = !id && (!gid || gid.startsWith("sock:")) && room.network[c].sockets.size === 0;
      if (unowned && !userId && nameOf(room, c) !== WAITING_NAME && nameOf(room, c) === name) {
        bind(c);
        return c;
      }
    }

    if (room.state.status !== "WAITING") return "spectator";
    const open: Color | null =
      room.state.blackName === WAITING_NAME ? "b" : room.state.whiteName === WAITING_NAME ? "w" : null;
    if (!open) return "spectator";
    const [hostName, joinName] = uniqueNames(nameOf(room, other(open)), name);
    bind(open);
    room.state = {
      ...room.state,
      status: "LIVE",
      whiteName: open === "w" ? joinName : hostName,
      blackName: open === "b" ? joinName : hostName,
    };
    // The host may have closed the page while waiting; give them the normal time to come back.
    const host = other(open);
    if (room.network[host].sockets.size === 0) room.network[host].disconnectedAt = Date.now();
    goLive(room);
    void save(room);
    broadcastState(room);
    return open;
  }

  function sendAll(socket: Socket, room: LiveGameRoom, role: Role) {
    socket.emit("game:role", { role });
    socket.emit("game:spectator_count", { count: room.spectators.size });
    socket.emit("game:state", statePayload(room));
    socket.emit("game:network", networkPayload(room));
  }

  // ---------------------------------------------------------------- matchmaking

  interface QueueEntry extends SeatInput {
    socketId: string;
    settings: GameSettings;
  }
  const queue: QueueEntry[] = [];

  function leaveQueue(match: (q: QueueEntry) => boolean) {
    for (let i = queue.length - 1; i >= 0; i--) if (match(queue[i]!)) queue.splice(i, 1);
  }

  async function joinQueue(socket: Socket, raw: Record<string, unknown>) {
    const auth = socket.data.user as TokenPayload | null | undefined;
    const settings = parseSettings({ ...raw, initialFen: undefined, liveAnalysisEnabled: false, allowTakeback: false });
    if ("error" in settings) {
      socket.emit("queue:error", { error: settings.error });
      return;
    }
    const guestId = auth ? null : str(raw.guestId, 80) || `sock:${socket.id}`;
    const rating = auth ? await loadRating(auth.userId, ratingCategory(settings)).catch(() => 1200) : 1200;
    if (!socket.connected) return;
    const me: QueueEntry = {
      socketId: socket.id,
      id: auth?.userId ?? null,
      guestId,
      name: auth?.username ?? (str(raw.playerName, 24) || "Player 7"),
      rating,
      settings,
    };
    // One place in the queue per person, so two tabs never get paired with each other.
    leaveQueue((q) => q.socketId === socket.id || (me.id ? q.id === me.id : q.guestId === me.guestId));

    const same = (a: GameSettings, b: GameSettings) =>
      a.variant === b.variant &&
      a.baseSeconds === b.baseSeconds &&
      a.incrementSeconds === b.incrementSeconds &&
      a.isArmageddon === b.isArmageddon;
    const candidates = queue.filter(
      (q) => same(q.settings, settings) && io.sockets.sockets.has(q.socketId)
    );
    const opp = candidates.sort(
      (a, b) => Math.abs((a.rating ?? 1200) - rating) - Math.abs((b.rating ?? 1200) - rating)
    )[0];
    if (!opp) {
      queue.push(me);
      socket.emit("queue:waiting", { position: queue.length });
      return;
    }
    leaveQueue((q) => q === opp);
    [opp.name, me.name] = uniqueNames(opp.name, me.name);
    const [white, black] = Math.random() < 0.5 ? [me, opp] : [opp, me];
    const room = createGame(settings, { white, black });
    for (const [entry, color] of [[white, "w"], [black, "b"]] as const) {
      const s = io.sockets.sockets.get(entry.socketId);
      if (!s) continue;
      void s.join(channel(room));
      seat(s, room, color);
      s.emit("match:found", { gameId: room.state.id, color, state: publicState(room) });
    }
  }

  // ---------------------------------------------------------------- sockets

  const inviteLimiter = createRateLimiter(12, 60_000);
  const chatLimiter = createRateLimiter(8, 10_000);

  io.on("connection", (socket) => {
    const auth = (socket.data.user ?? null) as TokenPayload | null;

    if (auth) {
      const current = findActiveGame(auth.userId, null);
      presence.connect(auth.userId, socket.id, current?.room.state.id);
    }

    safeOn<Record<string, unknown>>(socket, "match:invite", (p) => {
      if (!auth || !isUuid(p.toUserId) || p.toUserId === auth.userId) return;
      if (!inviteLimiter.allow(auth.userId)) {
        socket.emit("match:invite_error", { error: "Too many challenges. Please wait a minute." });
        return;
      }
      const settings = parseSettings(p);
      if ("error" in settings) {
        socket.emit("match:invite_error", { error: settings.error });
        return;
      }
      const color: Color = p.colorPref === "w" || p.colorPref === "b" ? p.colorPref : Math.random() < 0.5 ? "w" : "b";
      const me: SeatInput = { id: auth.userId, name: auth.username };
      const room = createGame(
        settings,
        { white: color === "w" ? me : null, black: color === "b" ? me : null },
        { inviteCode: newInviteCode() }
      );
      const base = { gameId: room.state.id, inviteCode: room.inviteCode };
      socket.emit("match:invite_created", { ...base, color });
      presence.emitToUser(p.toUserId, "match:invite_received", {
        ...base,
        fromUserId: auth.userId,
        fromUsername: auth.username,
        variant: settings.variant,
        baseSeconds: settings.baseSeconds,
        incrementSeconds: settings.incrementSeconds,
        liveAnalysisEnabled: settings.liveAnalysisEnabled,
        allowTakeback: settings.allowTakeback,
        opponentColor: other(color),
      });
    });

    safeOn<{ gameId: string; accepted: boolean }>(socket, "match:invite_respond", (p) => {
      const room = typeof p.gameId === "string" ? rooms.get(p.gameId) : undefined;
      const creator = room?.whiteId ?? room?.blackId;
      if (!auth || !room || !creator || creator === auth.userId || room.state.status !== "WAITING") return;
      presence.emitToUser(creator, p.accepted ? "match:invite_accepted" : "match:invite_declined", {
        gameId: room.state.id,
        byUsername: auth.username,
      });
      if (p.accepted) socket.emit("match:invite_accepted", { gameId: room.state.id });
    });

    safeOn<Record<string, unknown>>(socket, "queue:join", (p) => joinQueue(socket, p));
    safeOn(socket, "queue:leave", () => leaveQueue((q) => q.socketId === socket.id));

    safeOn<{ gameId: string; playerName: string; guestId: string; spectate: boolean }>(
      socket,
      "game:join",
      async (p) => {
        const gameId = str(p.gameId, 40);
        const room = gameId ? await getRoom(gameId) : null;
        if (!room) {
          socket.emit("game:error", { gameId, error: "Game not found" });
          return;
        }
        if (!socket.connected) return;
        void socket.join(channel(room));
        const role: Role = p.spectate
          ? "spectator"
          : claimSeat(room, socket, {
              userId: auth?.userId ?? null,
              guestId: auth ? null : str(p.guestId, 80) || null,
              name: auth?.username ?? (str(p.playerName, 24) || "Player"),
            });
        if (role === "spectator") {
          const before = rolesOf(socket).get(gameId);
          if (before === "w" || before === "b") {
            unseat(socket, room);
            void socket.join(channel(room));
          }
          rolesOf(socket).set(gameId, "spectator");
          room.spectators.add(socket.id);
          io.to(channel(room)).emit("game:spectator_count", { count: room.spectators.size });
        } else {
          const wasParked = Boolean(room.parked);
          seat(socket, room, role);
          await unpark(room);
          if (wasParked) broadcastState(room);
          if (room.state.status === "LIVE") {
            presence.setGame(role === "w" ? room.whiteId : room.blackId, gameId);
          }
          broadcastNetwork(room);
        }
        sendAll(socket, room, role);
      }
    );

    safeOn<{ gameId: string }>(socket, "game:leave", (p) => {
      const room = typeof p.gameId === "string" ? rooms.get(p.gameId) : undefined;
      if (room) unseat(socket, room);
    });

    safeOn<{ gameId: string; clientTs: number; latencyMs: number }>(socket, "game:ping", (p) => {
      socket.emit("game:pong", { clientTs: p.clientTs });
      const s = seated(socket, p.gameId);
      if (!s || typeof p.latencyMs !== "number" || !Number.isFinite(p.latencyMs)) return;
      s.room.network[s.color].latencyMs = clampInt(p.latencyMs, 1, 9999, 60);
      broadcastNetwork(s.room);
    });

    safeOn<{
      gameId: string;
      from: string;
      to: string;
      promotion: "q" | "r" | "b" | "n";
      drop: Chess7DropRole;
      ply: number;
    }>(socket, "game:move", (p) => {
      const s = seated(socket, p.gameId);
      if (!s) {
        socket.emit("game:rejected", { gameId: p.gameId, error: "You are not a player in this game" });
        return;
      }
      const { room, color } = s;
      // Always answer a refused move with the real position so the board never stays out of step.
      const reject = (error: string) => {
        socket.emit("game:rejected", { gameId: room.state.id, error });
        socket.emit("game:state", statePayload(room));
      };
      if (room.state.status !== "LIVE") return reject("The game is not in progress");
      if (color !== room.state.turn) return reject("It is not your turn");
      if (typeof p.ply === "number" && p.ply !== room.state.moves.length) return reject("The position has changed");

      const now = Date.now();
      const elapsedMs = room.state.moves.length === 0 ? 0 : Math.max(0, now - room.lastMoveAt);
      if (room.state.moves.length > 0 && elapsedMs >= (color === "w" ? room.state.whiteTimeMs : room.state.blackTimeMs)) {
        flag(room, color);
        return;
      }
      const next = applyVariantMove(room.state, {
        from: str(p.from, 2),
        to: str(p.to, 2),
        promotion: p.promotion && "qrbn".includes(p.promotion) ? p.promotion : undefined,
        drop: p.drop || undefined,
        elapsedMs,
      });
      if (!next) return reject("Illegal move");

      room.state = next;
      room.lastMoveAt = now;
      // Moving declines the opponent's draw offer. A player's own offer stays open for the reply.
      if (room.drawOfferFrom === other(color)) room.drawOfferFrom = null;
      room.takebackFrom = null;
      if (next.status === "COMPLETED") {
        concluded(room);
        return;
      }
      armClock(room);
      broadcastState(room);
      void save(room);
    });

    safeOn<{ gameId: string }>(socket, "game:resign", (p) => {
      const s = seated(socket, p.gameId);
      if (!s || s.room.state.status !== "LIVE") return;
      finish(s.room, { result: lossFor(s.color), resultReason: `${nameOf(s.room, s.color)} resigned` });
    });

    /** Cancel an unanswered challenge, or call a game off before both players have moved. */
    safeOn<{ gameId: string }>(socket, "game:abort", (p) => {
      const s = seated(socket, p.gameId);
      if (!s || s.room.tournamentId) return;
      const { status, moves } = s.room.state;
      if (status === "WAITING") abort(s.room, "Challenge cancelled");
      else if (status === "LIVE" && moves.length < 2) {
        abort(s.room, `Game aborted by ${nameOf(s.room, s.color)}`);
      }
    });

    // Kept for older clients: the server checks the real clock itself.
    safeOn<{ gameId: string }>(socket, "game:flag", (p) => {
      const s = seated(socket, p.gameId);
      if (!s || s.room.state.status !== "LIVE" || s.room.state.moves.length === 0) return;
      const now = publicState(s.room);
      if ((now.turn === "w" ? now.whiteTimeMs : now.blackTimeMs) <= 0) flag(s.room, now.turn);
    });

    const acceptDraw = (room: LiveGameRoom) =>
      finish(room, {
        isDraw: true,
        result: room.state.isArmageddon ? "0-1" : "1/2-1/2",
        resultReason: room.state.isArmageddon ? "Draw in Armageddon (Black wins)" : "Draw agreed",
      });

    safeOn<{ gameId: string }>(socket, "game:draw_offer", (p) => {
      const s = seated(socket, p.gameId);
      if (!s || s.room.state.status !== "LIVE" || s.room.drawOfferFrom === s.color) return;
      if (s.room.drawOfferFrom === other(s.color)) return acceptDraw(s.room);
      s.room.drawOfferFrom = s.color;
      io.to(channel(s.room)).emit("game:draw_offered", { from: s.color });
    });
    safeOn<{ gameId: string }>(socket, "game:draw_accept", (p) => {
      const s = seated(socket, p.gameId);
      if (!s || s.room.state.status !== "LIVE" || s.room.drawOfferFrom !== other(s.color)) return;
      acceptDraw(s.room);
    });
    safeOn<{ gameId: string }>(socket, "game:draw_decline", (p) => {
      const s = seated(socket, p.gameId);
      if (!s || s.room.drawOfferFrom !== other(s.color)) return;
      s.room.drawOfferFrom = null;
      io.to(channel(s.room)).emit("game:draw_declined", { by: s.color });
    });

    safeOn<{ gameId: string }>(socket, "game:takeback_request", (p) => {
      const s = seated(socket, p.gameId);
      if (!s || s.room.state.status !== "LIVE" || !s.room.state.allowTakeback) return;
      if (!s.room.state.moves.some((m) => m.color === s.color)) return;
      s.room.takebackFrom = s.color;
      io.to(channel(s.room)).emit("game:takeback_requested", { from: s.color });
    });
    safeOn<{ gameId: string }>(socket, "game:takeback_accept", (p) => {
      const s = seated(socket, p.gameId);
      if (!s || s.room.state.status !== "LIVE" || s.room.takebackFrom !== other(s.color)) return;
      const { room } = s;
      // Undo back to the requester's last move, which may mean undoing the reply to it as well.
      let state = undoLastMove(room.state);
      if (state && room.state.turn === room.takebackFrom) state = undoLastMove(state);
      if (!state) return;
      room.state = state;
      room.takebackFrom = null;
      room.drawOfferFrom = null;
      room.lastMoveAt = Date.now();
      armClock(room);
      broadcastState(room);
      io.to(channel(room)).emit("game:takeback_resolved", { accepted: true });
      void save(room);
    });
    safeOn<{ gameId: string }>(socket, "game:takeback_decline", (p) => {
      const s = seated(socket, p.gameId);
      if (!s || !s.room.takebackFrom) return;
      s.room.takebackFrom = null;
      io.to(channel(s.room)).emit("game:takeback_resolved", { accepted: false });
    });

    safeOn<{ gameId: string }>(socket, "game:rematch", (p) => {
      const s = seated(socket, p.gameId);
      if (!s || s.room.tournamentId) return;
      const { room, color } = s;
      if (room.state.status !== "COMPLETED" && room.state.status !== "ABORTED") return;
      if (room.state.whiteName === WAITING_NAME || room.state.blackName === WAITING_NAME) return;
      if (!room.rematchGameId && room.rematchFrom !== other(color)) {
        room.rematchFrom = color;
        io.to(channel(room)).emit("game:rematch_offered", { from: color });
        return;
      }
      if (!room.rematchGameId) {
        const st = room.state;
        const custom = !room.isRated && !st.liveAnalysisEnabled;
        const next = createGame(
          {
            variant: st.variant,
            baseSeconds: st.baseSeconds,
            incrementSeconds: st.incrementSeconds,
            isArmageddon: Boolean(st.isArmageddon),
            liveAnalysisEnabled: Boolean(st.liveAnalysisEnabled),
            allowTakeback: Boolean(st.allowTakeback),
            initialFen: custom ? st.initialFen : undefined,
          },
          {
            white: { id: room.blackId, guestId: room.blackGuestId, name: st.blackName, rating: st.blackRating },
            black: { id: room.whiteId, guestId: room.whiteGuestId, name: st.whiteName, rating: st.whiteRating },
          }
        );
        room.rematchGameId = next.state.id;
        // Seat both players right away so neither is treated as missing while the page changes.
        for (const c of ["w", "b"] as const) {
          for (const sid of room.network[c].sockets) {
            const sock = io.sockets.sockets.get(sid);
            if (!sock) continue;
            void sock.join(channel(next));
            seat(sock, next, other(c));
          }
          if (next.network[c].sockets.size === 0) next.network[c].disconnectedAt = Date.now();
        }
        armAbandon(next, "w");
        armAbandon(next, "b");
      }
      for (const c of ["w", "b"] as const) {
        for (const sid of room.network[c].sockets) {
          io.to(sid).emit("game:rematch_ready", { gameId: room.rematchGameId, color: other(c) });
        }
      }
    });

    safeOn<{ gameId: string; sender: string; text: string }>(socket, "game:chat", (p) => {
      const room = typeof p.gameId === "string" ? rooms.get(p.gameId) : undefined;
      const role = room ? rolesOf(socket).get(room.state.id) : undefined;
      const text = str(p.text, 240);
      if (!room || !role || !text || !chatLimiter.allow(socket.id)) return;
      const msg = {
        id: crypto.randomUUID(),
        sender:
          role === "spectator"
            ? `${auth?.username ?? (str(p.sender, 24) || "Guest")} (Spectator)`
            : nameOf(room, role),
        text,
        timestamp: new Date().toISOString(),
      };
      room.chat.push(msg);
      if (room.chat.length > 200) room.chat.shift();
      io.to(channel(room)).emit("game:chat_message", msg);
    });

    socket.on("disconnect", () => {
      leaveQueue((q) => q.socketId === socket.id);
      for (const gameId of [...rolesOf(socket).keys()]) {
        const room = rooms.get(gameId);
        if (room) unseat(socket, room);
      }
      if (auth) presence.disconnect(auth.userId, socket.id);
    });
  });

  // ---------------------------------------------------------------- housekeeping

  function findActiveGame(userId: string | null, guestId: string | null) {
    for (const room of rooms.values()) {
      if (room.state.status !== "LIVE") continue;
      const color: Color | null =
        (userId && room.whiteId === userId) || (guestId && !room.whiteId && room.whiteGuestId === guestId)
          ? "w"
          : (userId && room.blackId === userId) || (guestId && !room.blackId && room.blackGuestId === guestId)
            ? "b"
            : null;
      if (color) return { room, color };
    }
    return null;
  }

  const finishedAt = new WeakMap<LiveGameRoom, number>();
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [id, room] of rooms) {
      if (room.dirty && !room.saving) void save(room);
      if (room.state.status === "LIVE" || room.dirty || room.saving) continue;
      if ((io.sockets.adapter.rooms.get(channel(room))?.size ?? 0) > 0) {
        finishedAt.set(room, now);
        continue;
      }
      const idle = now - (finishedAt.get(room) ?? finishedAt.set(room, now).get(room)!);
      // Rooms stay in the database; without one, keep them longer because memory is the only copy.
      if (idle > (process.env.DATABASE_URL ? 10 : 180) * 60_000) {
        clearTimers(room);
        rooms.delete(id);
      }
    }
  }, 60_000);
  sweep.unref();

  return {
    rooms,
    createGame,
    getRoom,
    newInviteCode,
    findActiveGame,
    restoreLiveGames,
    onFinished: (fn: (room: LiveGameRoom) => void | Promise<void>) => void finishedListeners.push(fn),
    async flushAll() {
      clearInterval(sweep);
      await Promise.all([...rooms.values()].map((r) => (r.dirty || r.saving ? save(r) : undefined)));
    },
  };
}
