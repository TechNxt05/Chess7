"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Brain, Check, Swords, UserPlus, X } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { apiFetch } from "@/lib/api";
import { getGuestId } from "@/lib/guest";
import { getChess7Socket } from "@/lib/socket";

export interface FriendItem {
  friendshipId: string;
  id: string;
  username: string;
  friendCode: string;
  status: "ONLINE" | "IN_GAME" | "OFFLINE";
  gameId?: string;
}

export interface IncomingMatchInvite {
  gameId: string;
  inviteCode: string;
  fromUserId: string;
  fromUsername: string;
  variant: string;
  baseSeconds: number;
  incrementSeconds: number;
  liveAnalysisEnabled: boolean;
  allowTakeback?: boolean;
  opponentColor: "w" | "b";
}

interface PresenceContextValue {
  friends: FriendItem[];
  onlineCount: number;
  refreshFriends: () => Promise<void>;
  sendMatchInvite: (params: {
    toUserId: string;
    variant: string;
    baseSeconds: number;
    incrementSeconds: number;
    colorPref?: "w" | "b" | "random";
    liveAnalysisEnabled?: boolean;
    allowTakeback?: boolean;
    initialFen?: string;
  }) => void;
}

const PresenceContext = createContext<PresenceContextValue | null>(null);

export function PresenceAndInvitesProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, loading, refreshMe, setPendingFriendCount } = useAuth();
  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [incomingInvite, setIncomingInvite] = useState<IncomingMatchInvite | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [activeGameBanner, setActiveGameBanner] = useState<{
    id: string;
    whiteName: string;
    blackName: string;
  } | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (pathname?.startsWith("/game/")) {
      setActiveGameBanner(null);
      return;
    }
    if (loading) return;
    const guestId = user ? "" : getGuestId();
    const qs = guestId ? `?guestId=${encodeURIComponent(guestId)}` : "";
    void apiFetch<{
      activeGame: { id: string; whiteName: string; blackName: string } | null;
    }>(`/api/games/active${qs}`)
      .then((res) => {
        if (!res.activeGame) {
          setActiveGameBanner(null);
          return;
        }
        setActiveGameBanner(res.activeGame);
        // Jump back in once per game. After that the banner is enough, so the player is never
        // stuck being sent back whenever they open the home or play page.
        const key = `chess7_resumed_${res.activeGame.id}`;
        let resumed = true;
        try {
          resumed = sessionStorage.getItem(key) === "1";
          sessionStorage.setItem(key, "1");
        } catch {
          // storage blocked: rely on the banner
        }
        if (!resumed && (pathname === "/" || pathname === "/play")) {
          router.replace(`/game/${res.activeGame.id}`);
        }
      })
      .catch(() => {});
  }, [user, loading, pathname, router]);

  const userId = user?.id;
  // Stable identity: pages load data in effects that depend on it.
  const refreshFriends = useCallback(async () => {
    if (!userId) {
      setFriends([]);
      return;
    }
    try {
      const res = await apiFetch<{
        friends: FriendItem[];
        incoming: Array<{ friendshipId: string }>;
      }>("/api/friends");
      setFriends(res.friends ?? []);
      setPendingFriendCount(res.incoming?.length ?? 0);
    } catch {
      // ignore if offline
    }
  }, [userId, setPendingFriendCount]);

  useEffect(() => {
    void refreshFriends();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  useEffect(() => {
    if (!user) return;
    const socket = getChess7Socket();
    if (!socket.connected) socket.connect();

    const onPresence = ({
      userId,
      status,
      gameId,
    }: {
      userId: string;
      status: "ONLINE" | "IN_GAME" | "OFFLINE";
      gameId?: string;
    }) => {
      setFriends((prev) =>
        prev.map((f) => (f.id === userId ? { ...f, status, gameId } : f))
      );
    };

    const onFriendRequest = ({ fromUsername }: { fromUsername: string }) => {
      setPendingFriendCount((c) => c + 1);
      setToastMsg(`${fromUsername} sent you a friend request!`);
      setTimeout(() => setToastMsg(null), 5000);
    };

    const onFriendAccepted = ({ byUsername }: { byUsername: string }) => {
      setToastMsg(`${byUsername} accepted your friend request!`);
      setTimeout(() => setToastMsg(null), 5000);
      void refreshFriends();
      void refreshMe();
    };

    const onInviteReceived = (invite: IncomingMatchInvite) => {
      setIncomingInvite(invite);
    };

    const onInviteCreated = ({
      gameId,
      color,
    }: {
      gameId: string;
      color: "w" | "b";
    }) => {
      router.push(`/game/${gameId}?color=${color}`);
    };

    const onInviteError = ({ error }: { error: string }) => {
      setToastMsg(error);
      setTimeout(() => setToastMsg(null), 5000);
    };

    const onPairing = (p: { gameId: string; round: number; tournamentName: string }) => {
      setToastMsg(`${p.tournamentName}: round ${p.round} is starting!`);
      setTimeout(() => setToastMsg(null), 5000);
      router.push(`/game/${p.gameId}`);
    };

    const onFriendRemoved = () => void refreshFriends();
    // Statuses may have changed while the connection was down.
    const onConnect = () => void refreshFriends();

    const onInviteDeclined = ({ byUsername }: { byUsername: string }) => {
      setToastMsg(`${byUsername} declined your match invite.`);
      setTimeout(() => setToastMsg(null), 4000);
    };

    socket.on("presence:update", onPresence);
    socket.on("friend:request_received", onFriendRequest);
    socket.on("friend:accepted", onFriendAccepted);
    socket.on("match:invite_received", onInviteReceived);
    socket.on("match:invite_created", onInviteCreated);
    socket.on("match:invite_declined", onInviteDeclined);
    socket.on("match:invite_error", onInviteError);
    socket.on("tournament:pairing", onPairing);
    socket.on("friend:removed", onFriendRemoved);
    socket.on("connect", onConnect);

    return () => {
      socket.off("presence:update", onPresence);
      socket.off("friend:request_received", onFriendRequest);
      socket.off("friend:accepted", onFriendAccepted);
      socket.off("match:invite_received", onInviteReceived);
      socket.off("match:invite_created", onInviteCreated);
      socket.off("match:invite_declined", onInviteDeclined);
      socket.off("match:invite_error", onInviteError);
      socket.off("tournament:pairing", onPairing);
      socket.off("friend:removed", onFriendRemoved);
      socket.off("connect", onConnect);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, router]);

  const sendMatchInvite: PresenceContextValue["sendMatchInvite"] = (params) => {
    const socket = getChess7Socket();
    if (!socket.connected) socket.connect();
    socket.emit("match:invite", params);
  };

  const respondInvite = (accepted: boolean) => {
    if (!incomingInvite) return;
    const socket = getChess7Socket();
    socket.emit("match:invite_respond", {
      gameId: incomingInvite.gameId,
      toUserId: incomingInvite.fromUserId,
      accepted,
    });
    const target = `/game/${incomingInvite.gameId}?color=${incomingInvite.opponentColor}`;
    setIncomingInvite(null);
    if (accepted) {
      router.push(target);
    }
  };

  const onlineCount = friends.filter((f) => f.status !== "OFFLINE").length;

  return (
    <PresenceContext.Provider value={{ friends, onlineCount, refreshFriends, sendMatchInvite }}>
      {children}

      {/* Global Friend / Status Toast */}
      {toastMsg && (
        <div className="fixed right-4 top-16 z-50 flex items-center gap-2 rounded-2xl border border-amber-400/40 bg-slate-900/95 px-4 py-3 text-xs font-bold text-white shadow-2xl backdrop-blur">
          <UserPlus className="h-4 w-4 text-amber-400" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Global Incoming Match Challenge Modal/Banner (PC + Mobile) */}
      {incomingInvite && (
        <div className="fixed inset-x-3 bottom-20 z-50 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:w-96">
          <div className="rounded-3xl border border-amber-400/50 bg-slate-950/95 p-4 shadow-2xl backdrop-blur">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-400/20 text-amber-300">
                  <Swords className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-amber-300">
                    Match Challenge
                  </p>
                  <p className="text-sm font-black text-white">
                    {incomingInvite.fromUsername} wants to play!
                  </p>
                </div>
              </div>
              <button
                onClick={() => respondInvite(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                aria-label="Dismiss invite"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] font-bold">
              <span className="rounded-lg bg-white/10 px-2 py-1 text-slate-200 uppercase">
                {incomingInvite.variant}
              </span>
              <span className="rounded-lg bg-white/10 px-2 py-1 text-slate-200">
                {Math.round(incomingInvite.baseSeconds / 60)}+{incomingInvite.incrementSeconds}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 ${
                  incomingInvite.liveAnalysisEnabled
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-slate-800 text-slate-400"
                }`}
              >
                <Brain className="h-3 w-3" />
                Live Analysis: {incomingInvite.liveAnalysisEnabled ? "ON (Both)" : "OFF"}
              </span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                onClick={() => respondInvite(false)}
                className="rounded-xl border border-white/15 bg-white/5 py-2.5 text-xs font-bold text-slate-200 hover:bg-white/10"
              >
                Decline
              </button>
              <button
                onClick={() => respondInvite(true)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 py-2.5 text-xs font-black text-slate-950 hover:bg-amber-300"
              >
                <Check className="h-4 w-4" /> Accept & Play
              </button>
            </div>
          </div>
        </div>
      )}
      {activeGameBanner && !pathname?.startsWith("/game/") && (
        <button
          type="button"
          onClick={() => router.push(`/game/${activeGameBanner.id}`)}
          className="fixed bottom-20 right-4 z-50 flex items-center gap-2 rounded-2xl border border-emerald-400/50 bg-slate-950/95 px-4 py-2.5 text-xs font-black text-emerald-300 shadow-2xl backdrop-blur hover:bg-slate-900 sm:bottom-5"
        >
          <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
          Live Match: {activeGameBanner.whiteName} vs {activeGameBanner.blackName} — Resume →
        </button>
      )}
    </PresenceContext.Provider>
  );
}

export function usePresence() {
  const ctx = useContext(PresenceContext);
  if (!ctx) throw new Error("usePresence must be used inside PresenceAndInvitesProvider");
  return ctx;
}
