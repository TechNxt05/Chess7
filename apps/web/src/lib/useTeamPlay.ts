"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthContext";
import { apiFetch } from "@/lib/api";
import { getGuestId, getGuestName, setGuestName } from "@/lib/guest";
import { getChess7Socket, waitForSocket } from "@/lib/socket";

export interface TeamMessage {
  id: string;
  sender: string;
  text: string;
}

/** Who we are in 2v2 rooms: the account when signed in, otherwise this browser's guest. */
function useTeamIdentity() {
  const { user, loading } = useAuth();
  const [guestName, setName] = useState("");
  useEffect(() => setName(getGuestName()), []);
  const playerId = loading ? "" : (user?.id ?? getGuestId());
  const saveName = useCallback((name: string) => {
    const clean = name.trim().slice(0, 24) || "Player 7";
    setGuestName(clean);
    setName(clean);
  }, []);
  return {
    playerId,
    playerName: user?.username || guestName || "Player 7",
    needsName: !loading && !user && !guestName,
    saveName,
  };
}

/** Live connection to one Bughouse ("bh") or Hand & Brain ("hb") room. */
export function useTeamRoom<Room extends { id: string }>(
  prefix: "bh" | "hb",
  id: string,
  onUpdate: (prev: Room, next: Room) => void
) {
  const me = useTeamIdentity();
  const { playerId } = me;
  const [room, setRoom] = useState<Room | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [online, setOnline] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [teamChat, setTeamChat] = useState<TeamMessage[]>([]);
  const roomRef = useRef<Room | null>(null);
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;
  const nameRef = useRef(me.playerName);
  nameRef.current = me.playerName;

  const emit = useCallback(
    (event: string, payload: Record<string, unknown> = {}) =>
      getChess7Socket().emit(`${prefix}:${event}`, {
        roomId: id,
        playerId,
        name: nameRef.current,
        ...payload,
      }),
    [prefix, id, playerId]
  );

  useEffect(() => {
    if (!playerId) return;
    const socket = getChess7Socket();
    roomRef.current = null;
    const join = () => {
      setOnline(true);
      emit("join_room");
    };
    const onDisconnect = () => setOnline(false);
    const onState = (next: Room) => {
      if (next.id !== id) return;
      if (roomRef.current) onUpdateRef.current(roomRef.current, next);
      roomRef.current = next;
      setRoom(next);
      setNotFound(false);
    };
    const onChat = (msg: TeamMessage) =>
      setRoom((prev) => {
        if (!prev) return prev;
        // Bughouse calls its public log `publicChat`, Hand & Brain calls it `chat`.
        const key = "publicChat" in prev ? "publicChat" : "chat";
        const log = (prev as unknown as Record<string, TeamMessage[]>)[key] ?? [];
        return log.some((m) => m.id === msg.id) ? prev : { ...prev, [key]: [...log, msg] };
      });
    const onTeam = (msg: TeamMessage) => setTeamChat((prev) => [...prev.slice(-49), msg]);
    let errorTimer: ReturnType<typeof setTimeout>;
    const onError = (p: { error: string }) => {
      setError(p.error);
      setResetKey((k) => k + 1);
      clearTimeout(errorTimer);
      errorTimer = setTimeout(() => setError(null), 3000);
    };
    const onNotFound = (p: { roomId: string }) => {
      if (p.roomId === id) setNotFound(true);
    };

    socket.on("connect", join);
    socket.on("disconnect", onDisconnect);
    socket.on(`${prefix}:state`, onState);
    socket.on(`${prefix}:chat_message`, onChat);
    socket.on(`${prefix}:team_message`, onTeam);
    socket.on(`${prefix}:error`, onError);
    socket.on(`${prefix}:not_found`, onNotFound);
    if (socket.connected) join();
    return () => {
      clearTimeout(errorTimer);
      emit("leave_room");
      socket.off("connect", join);
      socket.off("disconnect", onDisconnect);
      socket.off(`${prefix}:state`, onState);
      socket.off(`${prefix}:chat_message`, onChat);
      socket.off(`${prefix}:team_message`, onTeam);
      socket.off(`${prefix}:error`, onError);
      socket.off(`${prefix}:not_found`, onNotFound);
    };
  }, [prefix, id, playerId, emit]);

  return { ...me, room, notFound, online, error, resetKey, teamChat, emit };
}

/** Creating, joining by code, and queueing for a 2v2 game. `path` is also the page route. */
export function useTeamLobby(prefix: "bh" | "hb", path: "bughouse" | "hand-brain") {
  const router = useRouter();
  const me = useTeamIdentity();
  const [queuing, setQueuing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The request we are queued with, so a reconnect can put us back in line. */
  const queuedRef = useRef<Record<string, unknown> | null>(null);

  const open = useCallback(
    (roomId: string) => {
      queuedRef.current = null;
      setQueuing(false);
      router.push(`/${path}/${roomId}`);
    },
    [router, path]
  );

  const enterQueue = useCallback(
    async (body: Record<string, unknown>) => {
      const socket = await waitForSocket();
      if (queuedRef.current !== body) return;
      const res = await apiFetch<{ matched: boolean; roomId?: string }>(`/api/${path}/queue`, {
        method: "POST",
        body: JSON.stringify({ ...body, socketId: socket.id }),
      });
      if (res.matched && res.roomId && queuedRef.current === body) open(res.roomId);
    },
    [path, open]
  );

  const failQueue = useCallback((err: unknown) => {
    queuedRef.current = null;
    setQueuing(false);
    setError(err instanceof Error ? err.message : "Could not join the queue.");
  }, []);

  useEffect(() => {
    const socket = getChess7Socket();
    const onMatched = (p: { roomId: string }) => open(p.roomId);
    const onConnect = () => {
      if (queuedRef.current) enterQueue(queuedRef.current).catch(failQueue);
    };
    socket.on(`${prefix}:matched`, onMatched);
    socket.on("connect", onConnect);
    return () => {
      socket.off(`${prefix}:matched`, onMatched);
      socket.off("connect", onConnect);
    };
  }, [prefix, open, enterQueue, failQueue]);

  const leave = useCallback(
    (body: Record<string, unknown>) =>
      void apiFetch(`/api/${path}/queue/leave`, {
        method: "POST",
        body: JSON.stringify({ playerId: body.playerId }),
        keepalive: true,
      }).catch(() => {}),
    [path]
  );

  // Leaving the page leaves the queue.
  useEffect(
    () => () => {
      if (queuedRef.current) leave(queuedRef.current);
      queuedRef.current = null;
    },
    [leave]
  );

  const identity = (name: string) => {
    me.saveName(name);
    return { playerId: me.playerId, playerName: name.trim() || me.playerName };
  };

  const attempt = async (action: () => Promise<string>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      open(await action());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return {
    playerName: me.playerName,
    ready: Boolean(me.playerId),
    queuing,
    busy,
    error,
    createRoom: (name: string, settings: Record<string, unknown>) =>
      attempt(async () => {
        const res = await apiFetch<{ room: { id: string } }>(`/api/${path}/rooms`, {
          method: "POST",
          body: JSON.stringify({ ...settings, ...identity(name) }),
        });
        return res.room.id;
      }),
    joinCode: (name: string, code: string) =>
      attempt(async () => {
        identity(name);
        const res = await apiFetch<{ roomId: string }>(`/api/${path}/join-code`, {
          method: "POST",
          body: JSON.stringify({ code: code.trim().toUpperCase() }),
        });
        return res.roomId;
      }),
    joinQueue: (name: string, settings: Record<string, unknown>) => {
      setError(null);
      setQueuing(true);
      const body = { ...settings, ...identity(name) };
      queuedRef.current = body;
      enterQueue(body).catch(failQueue);
    },
    leaveQueue: () => {
      if (queuedRef.current) leave(queuedRef.current);
      queuedRef.current = null;
      setQueuing(false);
    },
  };
}
