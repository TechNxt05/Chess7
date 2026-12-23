import type { Server } from "socket.io";
import { and, eq, or } from "drizzle-orm";
import { db } from "./db/index.js";
import { friendships } from "./db/schema.js";

interface OnlineUserState {
  sockets: Set<string>;
  status: "ONLINE" | "IN_GAME";
  gameId?: string;
}

export type Presence = ReturnType<typeof createPresence>;

export function createPresence(io: Server) {
  const online = new Map<string, OnlineUserState>();

  function emitToUser(userId: string, event: string, data: unknown) {
    for (const sid of online.get(userId)?.sockets ?? []) io.to(sid).emit(event, data);
  }

  function get(userId: string): { status: "ONLINE" | "IN_GAME" | "OFFLINE"; gameId?: string } {
    const entry = online.get(userId);
    return entry ? { status: entry.status, gameId: entry.gameId } : { status: "OFFLINE" };
  }

  async function notifyFriends(userId: string) {
    if (!db) return;
    try {
      const rows = await db
        .select()
        .from(friendships)
        .where(
          and(
            eq(friendships.status, "ACCEPTED"),
            or(eq(friendships.requesterId, userId), eq(friendships.addresseeId, userId))
          )
        );
      const { status, gameId } = get(userId);
      for (const r of rows) {
        const friendId = r.requesterId === userId ? r.addresseeId : r.requesterId;
        emitToUser(friendId, "presence:update", { userId, status, gameId });
      }
    } catch (err) {
      console.warn("[presence] notify failed:", err instanceof Error ? err.message : err);
    }
  }

  return {
    emitToUser,
    get,
    notifyFriends,
    connect(userId: string, socketId: string, gameId?: string) {
      let entry = online.get(userId);
      if (!entry) {
        entry = { sockets: new Set(), status: gameId ? "IN_GAME" : "ONLINE", gameId };
        online.set(userId, entry);
      }
      entry.sockets.add(socketId);
      void notifyFriends(userId);
    },
    disconnect(userId: string, socketId: string) {
      const entry = online.get(userId);
      if (!entry) return;
      entry.sockets.delete(socketId);
      if (entry.sockets.size === 0) {
        online.delete(userId);
        void notifyFriends(userId);
      }
    },
    setGame(userId: string | null | undefined, gameId?: string) {
      const entry = userId ? online.get(userId) : undefined;
      if (!userId || !entry) return;
      entry.status = gameId ? "IN_GAME" : "ONLINE";
      entry.gameId = gameId;
      void notifyFriends(userId);
    },
  };
}
