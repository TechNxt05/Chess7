"use client";

import React, { useEffect, useState } from "react";
import { Brain, Hand, Hash, Swords, Users } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { useTeamLobby } from "@/lib/useTeamPlay";
import { MoveCountInput } from "@/components/MoveCountInput";
import { ROLE_SWITCH_DEFAULT, type HandBrainRoleSwitch, type HandBrainSeatKey } from "@chess7/chess-engine";

const TIME_CONTROLS = [
  { label: "3+0 Blitz", base: 180, inc: 0 },
  { label: "3+2 Blitz", base: 180, inc: 2 },
  { label: "5+0 Blitz", base: 300, inc: 0 },
  { label: "5+3 Blitz", base: 300, inc: 3 },
  { label: "10+0 Rapid", base: 600, inc: 0 },
];

export default function HandBrainLobbyPage() {
  const { user, ratings } = useAuth();
  const [guestName, setGuestName] = useState("Player 7");
  const [tcIdx, setTcIdx] = useState(3); // 5+3
  const [preferredRole, setPreferredRole] = useState<"BRAIN" | "HAND" | "ANY">("ANY");
  const [preferredSeat, setPreferredSeat] = useState<HandBrainSeatKey>("wBrain");
  const [variant, setVariant] = useState<"standard" | "chess960">("standard");
  const [lowTimeAutoHand, setLowTimeAutoHand] = useState(true);
  const [roleSwitchMode, setRoleSwitchMode] = useState<HandBrainRoleSwitch["mode"] | "off">("off");
  const [roleSwitchEvery, setRoleSwitchEvery] = useState(ROLE_SWITCH_DEFAULT);
  const [joinCode, setJoinCode] = useState("");
  const lobby = useTeamLobby("hb", "hand-brain");
  const { queuing, error } = lobby;

  const playerRating =
    ratings.find((r) => r.category === "BLITZ")?.rating ??
    ratings[0]?.rating ??
    1200;

  useEffect(() => setGuestName(lobby.playerName), [lobby.playerName]);

  const tc = TIME_CONTROLS[tcIdx]!;
  const timeControl = { baseSeconds: tc.base, incrementSeconds: tc.inc };
  const handleCreateFriendlyRoom = () =>
    lobby.createRoom(guestName, {
      ...timeControl,
      lowTimeAutoHand,
      variant,
      preferredSeat,
      roleSwitchMode,
      roleSwitchEvery,
    });
  const handleJoinCode = () => {
    if (joinCode.trim()) void lobby.joinCode(guestName, joinCode);
  };
  const handleQueue = () => {
    if (queuing) lobby.leaveQueue();
    else lobby.joinQueue(guestName, { preferredRole, ...timeControl });
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6">
      <div>
        <h1 className="text-2xl font-black text-white sm:text-3xl">
          Hand &amp; Brain (2v2 Team Chess)
        </h1>
        <p className="mt-1 text-xs text-slate-400 sm:text-sm">
          The <strong className="text-amber-300">Brain</strong> selects a piece type (e.g. Knight),
          and only those pieces highlight on the <strong className="text-cyan-300">Hand</strong>&apos;s
          board to make the move.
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
        {/* Friendly 4-Seat Room */}
        <div className="space-y-4 rounded-3xl border border-amber-400/25 bg-white/[0.03] p-5">
          <div className="flex items-center gap-2 text-amber-300">
            <Users className="h-5 w-5" />
            <h2 className="text-lg font-black text-white">Friendly 4-Player Room</h2>
          </div>
          <p className="text-xs text-slate-400">
            Share a 6-character code or link with friends. Claim Brain/Hand seats or fill empty
            seats with Bots!
          </p>

          <div>
            <div className="mb-1.5 text-[11px] font-bold uppercase text-slate-400">
              Time Control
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
          </div>

          <div>
            <div className="mb-1.5 text-[11px] font-bold uppercase text-slate-400">
              Your Starting Seat
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-xs font-bold">
              {(
                [
                  { id: "wBrain", label: "White Brain" },
                  { id: "wHand", label: "White Hand" },
                  { id: "bBrain", label: "Black Brain" },
                  { id: "bHand", label: "Black Hand" },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setPreferredSeat(s.id)}
                  className={`rounded-xl py-2 ${
                    preferredSeat === s.id
                      ? "bg-cyan-400 text-slate-950"
                      : "bg-white/5 text-slate-300 hover:bg-white/10"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1.5 text-[11px] font-bold uppercase text-slate-400">
              Brain &amp; Hand Roles
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs font-bold">
              {(
                [
                  { id: "off", label: "Classic (fixed)" },
                  { id: "same", label: "Switch: same for both" },
                  { id: "perTeam", label: "Switch: each team picks" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={roleSwitchMode === m.id}
                  onClick={() => setRoleSwitchMode(m.id)}
                  className={`rounded-xl px-3 py-1.5 ${
                    roleSwitchMode === m.id
                      ? "bg-amber-400 text-slate-950"
                      : "bg-white/5 text-slate-300 hover:bg-white/10"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            {roleSwitchMode !== "off" && (
              <div className="mt-2 space-y-2 rounded-xl border border-white/10 bg-slate-950/50 p-3 text-xs text-slate-300">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold">
                    {roleSwitchMode === "same" ? "Both teams switch every" : "Your team switches every"}
                  </span>
                  <span className="flex items-center gap-2">
                    <MoveCountInput
                      label="Moves before roles switch"
                      value={roleSwitchEvery}
                      onChange={setRoleSwitchEvery}
                    />
                    {roleSwitchEvery === 1 ? "move" : "moves"}
                  </span>
                </div>
                <p className="text-slate-400">
                  Brain and Hand trade places each time their team has made this many moves.
                  {roleSwitchMode === "perTeam" &&
                    " The other team starts on the same number and can enter its own in the room before the match."}
                </p>
              </div>
            )}
          </div>

          <div>
            <div className="mb-1.5 text-[11px] font-bold uppercase text-slate-400">
              Board Variant
            </div>
            <div className="flex gap-1.5 text-xs font-bold">
              {(
                [
                  { id: "standard", label: "Standard" },
                  { id: "chess960", label: "Chess960 (Fischer Random)" },
                ] as const
              ).map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setVariant(v.id)}
                  className={`rounded-xl px-3 py-1.5 ${
                    variant === v.id
                      ? "bg-amber-400 text-slate-950"
                      : "bg-white/5 text-slate-300 hover:bg-white/10"
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={lowTimeAutoHand}
              onChange={(e) => setLowTimeAutoHand(e.target.checked)}
              className="h-4 w-4 accent-amber-400"
            />
            Under-10s Auto-Hand (Hand moves freely below 10 seconds)
          </label>

          <button
            type="button"
            disabled={!lobby.ready || lobby.busy}
            onClick={() => void handleCreateFriendlyRoom()}
            className="disabled:opacity-60 w-full rounded-2xl bg-amber-400 py-3 text-sm font-black text-slate-950 hover:bg-amber-300"
          >
            Create Friendly Room →
          </button>

          <div className="flex gap-2 pt-2">
            <input
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="Enter 6-char room code..."
              className="min-w-0 flex-1 rounded-xl border border-white/15 bg-slate-900 px-3 py-2 font-mono text-xs uppercase text-white outline-none"
            />
            <button
              type="button"
              onClick={handleJoinCode}
              className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-4 py-2 text-xs font-bold text-white hover:bg-white/20"
            >
              <Hash className="h-3.5 w-3.5" /> Join
            </button>
          </div>
        </div>

        {/* Rating-Balanced 2v2 Queue */}
        <div className="space-y-4 rounded-3xl border border-cyan-400/25 bg-white/[0.03] p-5">
          <div className="flex items-center gap-2 text-cyan-300">
            <Swords className="h-5 w-5" />
            <h2 className="text-lg font-black text-white">Rating-Balanced 2v2 Queue</h2>
          </div>
          <p className="text-xs text-slate-400">
            Pairs similar-rating Hands against each other on the board and similar-rating Brains as
            captains. Your rating: <strong className="text-white">{playerRating}</strong>.
          </p>

          <div>
            <div className="mb-1.5 text-[11px] font-bold uppercase text-slate-400">
              Preferred Role
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs font-bold">
              <button
                type="button"
                onClick={() => setPreferredRole("BRAIN")}
                className={`inline-flex items-center justify-center gap-1 rounded-xl py-2.5 ${
                  preferredRole === "BRAIN"
                    ? "bg-amber-400 text-slate-950"
                    : "bg-white/5 text-slate-300"
                }`}
              >
                <Brain className="h-4 w-4" /> Brain
              </button>
              <button
                type="button"
                onClick={() => setPreferredRole("HAND")}
                className={`inline-flex items-center justify-center gap-1 rounded-xl py-2.5 ${
                  preferredRole === "HAND"
                    ? "bg-cyan-400 text-slate-950"
                    : "bg-white/5 text-slate-300"
                }`}
              >
                <Hand className="h-4 w-4" /> Hand
              </button>
              <button
                type="button"
                onClick={() => setPreferredRole("ANY")}
                className={`rounded-xl py-2.5 ${
                  preferredRole === "ANY"
                    ? "bg-emerald-400 text-slate-950"
                    : "bg-white/5 text-slate-300"
                }`}
              >
                Any Role
              </button>
            </div>
          </div>

          <button
            type="button"
            disabled={!lobby.ready}
            onClick={handleQueue}
            className="w-full rounded-2xl bg-cyan-400 py-3 text-sm font-black text-slate-950 hover:bg-cyan-300 disabled:opacity-60"
          >
            {queuing ? "Waiting for 4 Balanced Players... (Cancel)" : "Find 2v2 Match →"}
          </button>

          <div className="rounded-2xl border border-white/10 bg-slate-950/50 p-3 text-xs text-slate-400">
            <div className="font-bold text-slate-200">Quick Rules</div>
            <ul className="mt-1.5 list-disc space-y-1 pl-4">
              <li>Brain clicks a piece type; illegal/immobile pieces are automatically disabled.</li>
              <li>Only matching pieces highlight on the Hand&apos;s board.</li>
              <li>Castling is a <strong>King</strong> call; promotion is a <strong>Pawn</strong> call.</li>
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
