"use client";

import React, { useEffect, useState } from "react";
import { generateRoundRobinPairings } from "@chess7/benchmarking";
import type { LabModelId } from "@chess7/shared-types";
import { Plus, Trophy } from "lucide-react";
import { apiFetch } from "@/lib/api";

const COMPETITORS: Array<{ id: LabModelId; label: string }> = [
  { id: "stockfish-wasm", label: "Stockfish 19 (WASM)" },
  { id: "laya", label: "Laya (Open-Source)" },
  { id: "jev", label: "Jev (System-1)" },
  { id: "stockfish-native", label: "Stockfish 19 (Worker)" },
  { id: "lc0", label: "Lc0 (Neural Worker)" },
  { id: "maia", label: "Maia (Human NN Worker)" },
  { id: "berserk", label: "Berserk (Worker)" },
];

interface TournamentRow {
  id: string;
  name: string;
  format: string;
  rounds: number;
  status: string;
  players?: Array<{ modelId: string; score: number; wins: number; losses: number; draws: number }>;
}

export default function ChessLabTournamentsPage() {
  const [name, setName] = useState("Multi-Paradigm Round Robin");
  const [selected, setSelected] = useState<LabModelId[]>(["stockfish-wasm", "laya", "lc0"]);
  const [doubleRR, setDoubleRR] = useState(true);
  const [tournaments, setTournaments] = useState<TournamentRow[]>([]);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadTournaments = () => {
    apiFetch<{ tournaments: TournamentRow[] }>("/api/lab/tournaments")
      .then((res) => setTournaments(res.tournaments ?? []))
      .catch(() => undefined);
  };

  useEffect(() => {
    loadTournaments();
  }, []);

  const previewPairings = generateRoundRobinPairings(selected, doubleRR);

  const toggle = (id: LabModelId) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]));
  };

  const createTournament = async () => {
    if (selected.length < 2) {
      setError("Select at least 2 competitors.");
      return;
    }
    setCreating(true);
    setError(null);
    try {
      await apiFetch("/api/lab/tournaments", {
        method: "POST",
        body: JSON.stringify({
          name,
          format: "ROUND_ROBIN",
          modelIds: selected,
          doubleRoundRobin: doubleRR,
        }),
      });
      loadTournaments();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create tournament");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-5">
        <div className="space-y-4 rounded-2xl border border-white/10 bg-slate-950/70 p-5">
          <div className="flex items-center gap-2 text-sm font-black text-white">
            <Trophy className="h-4 w-4 text-amber-400" />
            Create AI Tournament
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-400">Tournament Name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-400">Competitors ({selected.length})</label>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {COMPETITORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => toggle(c.id)}
                  className={`rounded-xl border px-2.5 py-1.5 text-xs font-bold transition ${
                    selected.includes(c.id)
                      ? "border-cyan-400/50 bg-cyan-400/15 text-white"
                      : "border-white/10 bg-white/5 text-slate-400"
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={doubleRR}
              onChange={(e) => setDoubleRR(e.target.checked)}
            />
            Double Round-Robin (alternate White/Black colors)
          </label>

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          <button
            type="button"
            disabled={creating}
            onClick={createTournament}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-cyan-400 px-4 py-2.5 text-xs font-black text-slate-950 hover:bg-cyan-300 disabled:opacity-60"
          >
            <Plus className="h-4 w-4" />
            {creating ? "Creating..." : "Create Tournament"}
          </button>
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
          <div className="mb-2 text-xs font-black uppercase tracking-wider text-slate-400">
            Generated Pairings Preview ({previewPairings.length} games)
          </div>
          <div className="max-h-48 space-y-1.5 overflow-y-auto text-xs">
            {previewPairings.map((p, idx) => (
              <div key={idx} className="flex justify-between rounded-lg bg-slate-950/60 px-2.5 py-1.5">
                <span className="text-slate-400">R{p.round}</span>
                <span className="font-bold text-white">
                  {p.whiteModelId} (W) vs {p.blackModelId} (B)
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-4 lg:col-span-7">
        <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-5">
          <h2 className="mb-4 text-sm font-black text-white">Lab Tournaments</h2>
          {tournaments.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 p-8 text-center text-xs text-slate-400">
              No tournaments created yet. Configure competitors on the left to generate a color-balanced schedule.
            </div>
          ) : (
            <div className="space-y-3">
              {tournaments.map((t) => (
                <div key={t.id} className="rounded-xl border border-white/10 bg-white/5 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-black text-white">{t.name}</span>
                    <span className="rounded-full bg-cyan-400/20 px-2 py-0.5 text-[10px] font-bold text-cyan-300">
                      {t.format} • {t.status}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-300">
                    {(t.players ?? []).map((p) => (
                      <span key={p.modelId} className="rounded-lg bg-slate-950/70 px-2 py-1">
                        {p.modelId}: {p.score} pts ({p.wins}W-{p.draws}D-{p.losses}L)
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
