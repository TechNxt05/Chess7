"use client";

import React, { useEffect, useState } from "react";
import { Trophy, Users } from "lucide-react";
import { apiFetch } from "@/lib/api";

interface TournamentRow {
  id: string;
  name: string;
  format: string;
  variant: string;
  baseSeconds: number;
  incrementSeconds: number;
  rounds: number;
  status: string;
  players: Array<{ name: string; score: number; wins: number }>;
}

export default function TournamentsPage() {
  const [list, setList] = useState<TournamentRow[]>([]);
  const [name, setName] = useState("");
  const [format, setFormat] = useState("SWISS");
  const [playerName, setPlayerName] = useState("Player 7");

  const load = () => {
    void apiFetch<{ tournaments: TournamentRow[] }>("/api/tournaments")
      .then((res) => setList(res.tournaments))
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await apiFetch("/api/tournaments", {
      method: "POST",
      body: JSON.stringify({ name: name.trim(), format, baseSeconds: 300, incrementSeconds: 2 }),
    }).catch(() => {});
    setName("");
    load();
  };

  const handleJoin = async (id: string) => {
    await apiFetch(`/api/tournaments/${id}/join`, {
      method: "POST",
      body: JSON.stringify({ playerName: playerName.trim() || "Player 7" }),
    }).catch(() => {});
    load();
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div>
        <h1 className="text-2xl font-black text-white">Chess7 Tournaments</h1>
        <p className="text-xs text-slate-400">Swiss, Arena &amp; Round-Robin Events</p>
      </div>

      <form
        onSubmit={handleCreate}
        className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4"
      >
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Tournament Name (e.g. Dhoni #7 Blitz Cup)"
          className="flex-1 rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white outline-none"
        />
        <select
          value={format}
          onChange={(e) => setFormat(e.target.value)}
          className="rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white"
        >
          <option value="SWISS">Swiss System</option>
          <option value="ARENA">Arena</option>
          <option value="ROUND_ROBIN">Round Robin</option>
        </select>
        <input
          value={playerName}
          onChange={(e) => setPlayerName(e.target.value)}
          placeholder="Your Name"
          className="w-36 rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white"
        />
        <button
          type="submit"
          className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-slate-950"
        >
          + Host Tournament
        </button>
      </form>

      <div className="grid gap-4 sm:grid-cols-2">
        {list.length === 0 ? (
          <div className="col-span-2 rounded-2xl border border-dashed border-white/15 p-8 text-center text-xs text-slate-400">
            No tournaments hosted yet — create one above!
          </div>
        ) : (
          list.map((t) => (
            <div key={t.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
              <div className="flex items-start justify-between">
                <div>
                  <span className="rounded-full bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-300">
                    {t.format} • {Math.floor(t.baseSeconds / 60)}+{t.incrementSeconds}
                  </span>
                  <h2 className="mt-1.5 flex items-center gap-1.5 text-base font-black text-white">
                    <Trophy className="h-4 w-4 text-amber-400" /> {t.name}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => handleJoin(t.id)}
                  className="rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-black text-slate-950"
                >
                  Join
                </button>
              </div>
              <div className="mt-3 flex items-center gap-1.5 text-xs text-slate-400">
                <Users className="h-3.5 w-3.5" /> {t.players.length} Players
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
