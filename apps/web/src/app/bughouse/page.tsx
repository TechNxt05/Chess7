"use client";

import React, { useEffect, useState } from "react";
import { Hash, Repeat, Swords, Users } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { useTeamLobby } from "@/lib/useTeamPlay";
import type { BughouseSeatKey } from "@chess7/chess-engine";

const TIME_CONTROLS = [
  { label: "3+0 Blitz", base: 180, inc: 0 },
  { label: "3+2 Blitz", base: 180, inc: 2 },
  { label: "5+0 Blitz", base: 300, inc: 0 },
  { label: "5+3 Blitz", base: 300, inc: 3 },
];

export default function BughouseLobbyPage() {
  const { user, ratings } = useAuth();
  const [guestName, setGuestName] = useState("Player 7");
  const [tcIdx, setTcIdx] = useState(0);
  const [preferredSeat, setPreferredSeat] = useState<BughouseSeatKey>("aWhite");
  const [ruleset, setRuleset] = useState<"standard" | "kingofthehill">("standard");
  const [joinCode, setJoinCode] = useState("");
  const lobby = useTeamLobby("bh", "bughouse");
  const { queuing, error } = lobby;

  const playerRating =
    ratings.find((r) => r.category === "BLITZ")?.rating ?? ratings[0]?.rating ?? 1200;

  useEffect(() => setGuestName(lobby.playerName), [lobby.playerName]);

  const tc = TIME_CONTROLS[tcIdx]!;
  const timeControl = { baseSeconds: tc.base, incrementSeconds: tc.inc };
  const handleCreateFriendlyRoom = () =>
    lobby.createRoom(guestName, {
      ...timeControl,
      ruleset,
      preferredSeat,
    });
  const handleJoinCode = () => {
    if (joinCode.trim()) void lobby.joinCode(guestName, joinCode);
  };
  const handleQueue = () => {
    if (queuing) lobby.leaveQueue();
    else lobby.joinQueue(guestName, { ...timeControl });
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6">
      <div>
        <h1 className="text-2xl font-black text-white sm:text-3xl">
          Bughouse Chess (2v2 Dual-Board)
        </h1>
        <p className="mt-1 text-xs text-slate-400 sm:text-sm">
          Captures on your board transfer to your teammate&apos;s reserve on the other board. Drop
          pieces to attack, block checks, or deliver checkmate!
        </p>
      </div>

      {!user && (
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
            Playing as Guest (no login needed for friendly rooms)
          </label>
          <input
            value={guestName}
            onChange={(e) => setGuestName(e.target.value)}
            placeholder="Your display name..."
            className="mt-1.5 w-full max-w-xs rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-sm text-white outline-none"
          />
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-4 rounded-3xl border border-amber-400/25 bg-white/[0.03] p-5">
          <div className="flex items-center gap-2 text-amber-300">
            <Users className="h-5 w-5" />
            <h2 className="text-lg font-black text-white">Friendly 4-Player Bughouse</h2>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {TIME_CONTROLS.map((tc, i) => (
              <button
                key={tc.label}
                type="button"
                onClick={() => setTcIdx(i)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
                  tcIdx === i
                    ? "bg-amber-400 text-slate-950"
                    : "bg-white/5 text-slate-300 hover:bg-white/10"
                }`}
              >
                {tc.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-xs font-bold">
            {(
              [
                { id: "aWhite", label: "Team A • Board A White" },
                { id: "bBlack", label: "Team A • Board B Black" },
                { id: "aBlack", label: "Team B • Board A Black" },
                { id: "bWhite", label: "Team B • Board B White" },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setPreferredSeat(s.id)}
                className={`rounded-xl py-2 px-2 ${
                  preferredSeat === s.id
                    ? "bg-cyan-400 text-slate-950"
                    : "bg-white/5 text-slate-300 hover:bg-white/10"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <div>
            <div className="mb-1.5 text-[11px] font-bold uppercase text-slate-400">
              Ruleset
            </div>
            <div className="flex gap-1.5 text-xs font-bold">
              {(
                [
                  { id: "standard", label: "Standard Bughouse" },
                  { id: "kingofthehill", label: "King of the Hill" },
                ] as const
              ).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRuleset(r.id)}
                  className={`rounded-xl px-3 py-1.5 ${
                    ruleset === r.id
                      ? "bg-amber-400 text-slate-950"
                      : "bg-white/5 text-slate-300 hover:bg-white/10"
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            disabled={!lobby.ready || lobby.busy}
            onClick={() => void handleCreateFriendlyRoom()}
            className="disabled:opacity-60 w-full rounded-2xl bg-amber-400 py-3 text-sm font-black text-slate-950 hover:bg-amber-300"
          >
            Create Friendly Bughouse Room →
          </button>

          <div className="flex gap-2">
            <input
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="Enter 6-char room code..."
              className="min-w-0 flex-1 rounded-xl border border-white/15 bg-slate-900 px-3 py-2 font-mono text-xs uppercase text-white outline-none"
            />
            <button
              type="button"
              onClick={handleJoinCode}
              className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-4 py-2 text-xs font-bold text-white"
            >
              <Hash className="h-3.5 w-3.5" /> Join
            </button>
          </div>
        </div>

        <div className="space-y-4 rounded-3xl border border-cyan-400/25 bg-white/[0.03] p-5">
          <div className="flex items-center gap-2 text-cyan-300">
            <Swords className="h-5 w-5" />
            <h2 className="text-lg font-black text-white">Rating-Balanced 2v2 Queue</h2>
          </div>
          <p className="text-xs text-slate-400">
            Automatically balances 4 players into Team A vs Team B ({playerRating} Elo).
          </p>

          <button
            type="button"
            disabled={!lobby.ready}
            onClick={handleQueue}
            className="w-full rounded-2xl bg-cyan-400 py-3 text-sm font-black text-slate-950 hover:bg-cyan-300 disabled:opacity-60"
          >
            {queuing ? "Waiting for 4 Bughouse Players... (Cancel)" : "Find 2v2 Bughouse Match →"}
          </button>

          <div className="space-y-1.5 rounded-2xl border border-white/10 bg-slate-950/50 p-3 text-xs text-slate-400">
            <div className="flex items-center gap-1.5 font-bold text-slate-200">
              <Repeat className="h-3.5 w-3.5 text-amber-300" /> Key Rules
            </div>
            <ul className="list-disc space-y-1 pl-4">
              <li>Captures transfer to your partner&apos;s reserve (promoted pieces transfer as Pawns).</li>
              <li>Pawns cannot be dropped on the 1st or 8th rank.</li>
              <li>Checkmate, flag, or resignation on either board wins the match for that team.</li>
            </ul>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-400/30 bg-rose-500/15 px-4 py-2.5 text-xs font-bold text-rose-200">
          {error}
        </div>
      )}
    </div>
  );
}
