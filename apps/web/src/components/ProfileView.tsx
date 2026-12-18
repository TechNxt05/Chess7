"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Award,
  Brain,
  Crown,
  Eye,
  Flame,
  History,
  Sparkles,
  Swords,
  Target,
  Trophy,
  UserPlus,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { usePresence } from "@/components/PresenceAndInvitesProvider";
import { apiFetch } from "@/lib/api";

interface ProfileResponse {
  user: {
    id: string;
    username: string;
    friendCode: string;
    xp: number;
    level: number;
    rankTitle: string;
    currentLevelXp: number;
    nextLevelXp: number;
    presenceStatus: "ONLINE" | "IN_GAME" | "OFFLINE";
    currentGameId: string | null;
  };
  isSelf: boolean;
  isFriend: boolean;
  ratings: Array<{
    category: string;
    rating: number;
    gamesPlayed: number;
    wins: number;
    losses: number;
    draws: number;
  }>;
  stats: {
    totalGames: number;
    wins: number;
    losses: number;
    draws: number;
    winPct: number;
    lossPct: number;
    drawPct: number;
    averageAccuracy: number | null;
    bestMoveCount: number;
    brilliantCount: number;
    greatCount: number;
    inaccuracyCount: number;
    mistakeCount: number;
    blunderCount: number;
  };
  headToHeadSummary: Array<{
    opponentId: string | null;
    opponentName: string;
    games: number;
    wins: number;
    losses: number;
    draws: number;
    winPct: number;
  }>;
  headToHeadVsViewer: {
    total: number;
    viewerWins: number;
    targetWins: number;
    draws: number;
    viewerWinPct: number;
  } | null;
  recentMatches: Array<{
    id: string;
    whiteId: string | null;
    blackId: string | null;
    whiteName: string;
    blackName: string;
    variant: string;
    baseSeconds: number;
    incrementSeconds: number;
    result: string;
    resultReason: string | null;
    openingEco: string | null;
    openingName: string | null;
    whiteAccuracy: number | null;
    blackAccuracy: number | null;
    whiteBestMoves: number;
    blackBestMoves: number;
    pgn: string;
    movesCount: number;
    createdAt: string;
  }>;
}

export function ProfileView({ target }: { target: string }) {
  const { user: viewer } = useAuth();
  const { sendMatchInvite } = usePresence();
  const [data, setData] = useState<ProfileResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [friendMsg, setFriendMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetch<ProfileResponse>(`/api/profile/${encodeURIComponent(target)}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load profile");
    }
  }, [target]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) {
    return (
      <div className="mx-auto max-w-lg px-4 py-12 text-center">
        <div className="rounded-3xl border border-white/10 bg-white/5 p-8">
          <Crown className="mx-auto h-10 w-10 text-amber-400" />
          <h1 className="mt-3 text-lg font-black text-white">Profile Unavailable</h1>
          <p className="mt-1 text-xs text-slate-400">{error}</p>
          {target === "me" && !viewer && (
            <div className="mt-5 flex justify-center gap-3">
              <Link
                href="/login?next=/profile"
                className="rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-bold text-white"
              >
                Login
              </Link>
              <Link
                href="/register?next=/profile"
                className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-slate-950"
              >
                Register
              </Link>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (!data) {
    return <div className="p-10 text-center text-sm text-slate-400">Loading player profile...</div>;
  }

  const { user, stats, ratings, headToHeadSummary, headToHeadVsViewer, recentMatches, isSelf, isFriend } = data;
  const xpSpan = Math.max(1, user.nextLevelXp - user.currentLevelXp);
  const xpIntoLevel = Math.max(0, user.xp - user.currentLevelXp);
  const xpPct = Math.min(100, Math.round((xpIntoLevel / xpSpan) * 100));

  const handleAddFriend = async () => {
    try {
      const res = await apiFetch<{ message: string }>("/api/friends/request", {
        method: "POST",
        body: JSON.stringify({ target: user.id }),
      });
      setFriendMsg(res.message);
    } catch (err) {
      setFriendMsg(err instanceof Error ? err.message : "Failed to send request");
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      {/* Top Hero Card: Level, XP, Rank Title & Actions */}
      <div className="rounded-3xl border border-white/10 bg-gradient-to-br from-slate-900 via-slate-950 to-slate-900 p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 shadow-lg">
              <span className="text-[10px] font-black uppercase">LVL</span>
              <span className="text-2xl font-black leading-none">{user.level}</span>
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-black text-white">{user.username}</h1>
                <span className="rounded-lg bg-amber-400/20 px-2 py-0.5 text-xs font-black text-amber-300">
                  {user.rankTitle}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    user.presenceStatus === "ONLINE"
                      ? "bg-emerald-500/20 text-emerald-300"
                      : user.presenceStatus === "IN_GAME"
                        ? "bg-amber-500/20 text-amber-300"
                        : "bg-white/10 text-slate-400"
                  }`}
                >
                  ● {user.presenceStatus === "IN_GAME" ? "In Game" : user.presenceStatus}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Friend Code: <span className="font-mono font-bold text-amber-300">{user.friendCode}</span> ·{" "}
                {user.xp} XP
              </p>
            </div>
          </div>

          {!isSelf && (
            <div className="flex flex-wrap items-center gap-2">
              {user.presenceStatus === "IN_GAME" && user.currentGameId && (
                <Link
                  href={`/game/${user.currentGameId}?spectate=1`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3.5 py-2 text-xs font-bold text-amber-300"
                >
                  <Eye className="h-3.5 w-3.5" /> Watch Live
                </Link>
              )}
              {viewer && !isFriend && (
                <button
                  onClick={handleAddFriend}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-bold text-white hover:bg-white/10"
                >
                  <UserPlus className="h-3.5 w-3.5" /> Add Friend
                </button>
              )}
              {viewer && (
                <button
                  onClick={() =>
                    sendMatchInvite({
                      toUserId: user.id,
                      variant: "standard",
                      baseSeconds: 300,
                      incrementSeconds: 2,
                      liveAnalysisEnabled: false,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-slate-950 hover:bg-amber-300"
                >
                  <Swords className="h-3.5 w-3.5" /> Challenge 5+2
                </button>
              )}
            </div>
          )}
        </div>

        {friendMsg && <p className="mt-2 text-xs font-bold text-emerald-300">{friendMsg}</p>}

        {/* XP Progress Bar */}
        <div className="mt-5">
          <div className="mb-1 flex justify-between text-[11px] font-bold text-slate-400">
            <span>Level {user.level} Progress</span>
            <span>
              {xpIntoLevel} / {xpSpan} XP to Level {user.level + 1}
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all"
              style={{ width: `${xpPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Head-to-Head vs Viewer Banner (when viewing a friend's profile) */}
      {headToHeadVsViewer && (
        <div className="rounded-3xl border border-amber-400/30 bg-amber-400/10 p-5">
          <h2 className="flex items-center gap-2 text-sm font-black text-amber-300">
            <Swords className="h-4 w-4" /> Head-to-Head: You vs {user.username}
          </h2>
          {headToHeadVsViewer.total === 0 ? (
            <p className="mt-1 text-xs text-slate-300">
              You haven&apos;t completed a match against {user.username} yet. Send a challenge!
            </p>
          ) : (
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="rounded-2xl bg-slate-950/60 p-3 text-center">
                <p className="text-[10px] text-slate-400">Played</p>
                <p className="text-lg font-black text-white">{headToHeadVsViewer.total}</p>
              </div>
              <div className="rounded-2xl bg-slate-950/60 p-3 text-center">
                <p className="text-[10px] text-emerald-300">Your Wins</p>
                <p className="text-lg font-black text-emerald-300">{headToHeadVsViewer.viewerWins}</p>
              </div>
              <div className="rounded-2xl bg-slate-950/60 p-3 text-center">
                <p className="text-[10px] text-rose-300">{user.username} Wins</p>
                <p className="text-lg font-black text-rose-300">{headToHeadVsViewer.targetWins}</p>
              </div>
              <div className="rounded-2xl bg-slate-950/60 p-3 text-center">
                <p className="text-[10px] text-slate-400">Draws</p>
                <p className="text-lg font-black text-slate-200">{headToHeadVsViewer.draws}</p>
              </div>
              <div className="rounded-2xl bg-slate-950/60 p-3 text-center">
                <p className="text-[10px] text-amber-300">Your Win %</p>
                <p className="text-lg font-black text-amber-300">{headToHeadVsViewer.viewerWinPct}%</p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Overall Stats + Move Quality Breakdown */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 rounded-3xl border border-white/10 bg-white/5 p-5 lg:col-span-6">
          <h2 className="flex items-center gap-2 text-sm font-black text-white">
            <Trophy className="h-4 w-4 text-amber-400" /> Performance &amp; Accuracy
          </h2>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl bg-slate-950/60 p-3">
              <p className="text-[10px] text-slate-400">Games</p>
              <p className="text-xl font-black text-white">{stats.totalGames}</p>
            </div>
            <div className="rounded-2xl bg-slate-950/60 p-3">
              <p className="text-[10px] text-emerald-300">Win %</p>
              <p className="text-xl font-black text-emerald-300">{stats.winPct}%</p>
            </div>
            <div className="rounded-2xl bg-slate-950/60 p-3">
              <p className="text-[10px] text-cyan-300">Avg Accuracy</p>
              <p className="text-xl font-black text-cyan-300">
                {stats.averageAccuracy !== null ? `${stats.averageAccuracy}%` : "—"}
              </p>
            </div>
            <div className="rounded-2xl bg-slate-950/60 p-3">
              <p className="text-[10px] text-amber-300">Best Moves</p>
              <p className="text-xl font-black text-amber-300">{stats.bestMoveCount}</p>
            </div>
          </div>

          <div className="rounded-2xl bg-slate-950/60 p-3 text-xs">
            <div className="mb-1.5 flex justify-between font-bold">
              <span className="text-emerald-300">W: {stats.wins} ({stats.winPct}%)</span>
              <span className="text-slate-300">D: {stats.draws} ({stats.drawPct}%)</span>
              <span className="text-rose-300">L: {stats.losses} ({stats.lossPct}%)</span>
            </div>
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-white/10">
              <div className="bg-emerald-400" style={{ width: `${stats.winPct}%` }} />
              <div className="bg-slate-400" style={{ width: `${stats.drawPct}%` }} />
              <div className="bg-rose-500" style={{ width: `${stats.lossPct}%` }} />
            </div>
          </div>

          {/* Ratings by Category */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {ratings.map((r) => (
              <div key={r.category} className="rounded-xl border border-white/10 bg-slate-950/50 p-2.5">
                <p className="text-[10px] font-bold text-slate-400">{r.category}</p>
                <p className="text-base font-black text-white">{r.rating}</p>
                <p className="text-[10px] text-slate-400">
                  {r.wins}W-{r.losses}L-{r.draws}D
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Move Quality Counts */}
        <div className="space-y-4 rounded-3xl border border-white/10 bg-white/5 p-5 lg:col-span-6">
          <h2 className="flex items-center gap-2 text-sm font-black text-white">
            <Target className="h-4 w-4 text-emerald-400" /> Move Quality Breakdown (All Analyzed Games)
          </h2>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-cyan-400/20 bg-cyan-500/10 p-3">
              <p className="flex items-center gap-1 text-[11px] font-bold text-cyan-300">
                <Sparkles className="h-3.5 w-3.5" /> Brilliant (!!)
              </p>
              <p className="mt-1 text-2xl font-black text-white">{stats.brilliantCount}</p>
            </div>
            <div className="rounded-2xl border border-blue-400/20 bg-blue-500/10 p-3">
              <p className="flex items-center gap-1 text-[11px] font-bold text-blue-300">
                <Flame className="h-3.5 w-3.5" /> Great (!)
              </p>
              <p className="mt-1 text-2xl font-black text-white">{stats.greatCount}</p>
            </div>
            <div className="rounded-2xl border border-emerald-400/20 bg-emerald-500/10 p-3">
              <p className="flex items-center gap-1 text-[11px] font-bold text-emerald-300">
                <Award className="h-3.5 w-3.5" /> Best (★)
              </p>
              <p className="mt-1 text-2xl font-black text-white">{stats.bestMoveCount}</p>
            </div>
            <div className="rounded-2xl border border-amber-400/20 bg-amber-500/10 p-3">
              <p className="text-[11px] font-bold text-amber-300">Inaccuracies (?!)</p>
              <p className="mt-1 text-2xl font-black text-white">{stats.inaccuracyCount}</p>
            </div>
            <div className="rounded-2xl border border-orange-400/20 bg-orange-500/10 p-3">
              <p className="text-[11px] font-bold text-orange-300">Mistakes (?)</p>
              <p className="mt-1 text-2xl font-black text-white">{stats.mistakeCount}</p>
            </div>
            <div className="rounded-2xl border border-rose-400/20 bg-rose-500/10 p-3">
              <p className="text-[11px] font-bold text-rose-300">Blunders (??)</p>
              <p className="mt-1 text-2xl font-black text-white">{stats.blunderCount}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Head-to-Head Rivals & Previous Matches */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-3xl border border-white/10 bg-white/5 p-5 lg:col-span-5">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-black text-white">
            <Swords className="h-4 w-4 text-amber-400" /> Head-to-Head Rivals
          </h2>
          {headToHeadSummary.length === 0 ? (
            <p className="text-xs text-slate-400">Play matches to build your head-to-head record.</p>
          ) : (
            <div className="space-y-2">
              {headToHeadSummary.map((h, i) => (
                <div
                  key={`${h.opponentName}-${i}`}
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2 text-xs"
                >
                  <div>
                    {h.opponentId ? (
                      <Link
                        href={`/profile/${h.opponentId}`}
                        className="font-bold text-white hover:text-amber-300 hover:underline"
                      >
                        {h.opponentName}
                      </Link>
                    ) : (
                      <span className="font-bold text-white">{h.opponentName}</span>
                    )}
                    <p className="text-[10px] text-slate-400">
                      {h.games} games · {h.wins}W-{h.losses}L-{h.draws}D
                    </p>
                  </div>
                  <span className="rounded-lg bg-amber-400/15 px-2 py-1 font-black text-amber-300">
                    {h.winPct}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-3xl border border-white/10 bg-white/5 p-5 lg:col-span-7">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-black text-white">
            <History className="h-4 w-4 text-amber-400" /> Previous Matches &amp; Analysis
          </h2>
          {recentMatches.length === 0 ? (
            <p className="text-xs text-slate-400">No completed matches recorded yet.</p>
          ) : (
            <div className="space-y-2.5">
              {recentMatches.map((m) => {
                const isWhite = m.whiteId === user.id;
                const myAcc = isWhite ? m.whiteAccuracy : m.blackAccuracy;
                const myBest = isWhite ? m.whiteBestMoves : m.blackBestMoves;
                const won = (isWhite && m.result === "1-0") || (!isWhite && m.result === "0-1");
                const drew = m.result === "1/2-1/2";
                return (
                  <div
                    key={m.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-3 text-xs"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-black ${
                            won
                              ? "bg-emerald-500/20 text-emerald-300"
                              : drew
                                ? "bg-slate-600/40 text-slate-200"
                                : "bg-rose-500/20 text-rose-300"
                          }`}
                        >
                          {won ? "WIN" : drew ? "DRAW" : "LOSS"}
                        </span>
                        <span className="font-bold text-white">
                          {m.whiteName} vs {m.blackName}
                        </span>
                        <span className="text-[10px] uppercase text-amber-300">
                          {m.variant} · {Math.round(m.baseSeconds / 60)}+{m.incrementSeconds}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-400">
                        {m.openingName ? `${m.openingEco}: ${m.openingName} · ` : ""}
                        {m.movesCount} plies
                        {myAcc !== null ? ` · Accuracy: ${myAcc}%` : ""}
                        {myBest > 0 ? ` · Best Moves: ${myBest}` : ""}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {m.pgn && (
                        <Link
                          href={`/analysis?pgn=${encodeURIComponent(m.pgn)}`}
                          className="inline-flex items-center gap-1 rounded-xl bg-amber-400 px-3 py-1.5 text-[11px] font-black text-slate-950 hover:bg-amber-300"
                        >
                          <Brain className="h-3.5 w-3.5" /> Analyze
                        </Link>
                      )}
                      <Link
                        href={`/game/${m.id}?spectate=1`}
                        className="rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-bold text-slate-200 hover:bg-white/10"
                      >
                        Board
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
