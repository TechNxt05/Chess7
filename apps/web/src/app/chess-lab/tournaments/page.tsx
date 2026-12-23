"use client";

import React, { useEffect, useRef, useState } from "react";
import { competitorLabel, generateRoundRobinPairings } from "@chess7/benchmarking";
import { Loader2, Play, Plus, Square, Trophy } from "lucide-react";
import { Chess7Board } from "@/components/Chess7Board";
import { useAuth } from "@/components/AuthContext";
import { apiFetch } from "@/lib/api";
import { LAB_COMPETITORS, isAvailable, runLabBattle, useLabAvailability } from "@/lib/labBattle";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

interface TournamentRow {
  id: string;
  name: string;
  format: string;
  rounds: number;
  status: string;
  createdBy: string | null;
  configJson?: {
    pairings?: Array<{ round: number; whiteModelId: string; blackModelId: string }>;
    results?: Record<string, string>;
  };
  players?: Array<{ modelId: string; score: number; wins: number; losses: number; draws: number }>;
}

export default function ChessLabTournamentsPage() {
  const [name, setName] = useState("Multi-Paradigm Round Robin");
  const [selected, setSelected] = useState<string[]>(["stockfish-wasm", "stockfish-wasm:5", "stockfish-wasm:0"]);
  const [doubleRR, setDoubleRR] = useState(true);
  const [tournaments, setTournaments] = useState<TournamentRow[]>([]);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { user } = useAuth();
  const health = useLabAvailability();
  const [movetimeMs, setMovetimeMs] = useState(150);
  /** The game being played now, in the tournament that is running in this tab. */
  const [live, setLive] = useState<{ id: string; title: string; fen: string } | null>(null);
  const runRef = useRef(0);

  const loadTournaments = () => {
    return apiFetch<{ tournaments: TournamentRow[] }>("/api/lab/tournaments")
      .then((res) => setTournaments(res.tournaments ?? []))
      .catch(() => undefined);
  };

  useEffect(() => {
    void loadTournaments();
    return () => {
      runRef.current += 1;
    };
  }, []);

  const stopRun = () => {
    runRef.current += 1;
    setLive(null);
  };

  /** Plays every game that has no result yet; each finished game is saved at once. */
  const runTournament = async (t: TournamentRow) => {
    const run = ++runRef.current;
    const stopped = () => runRef.current !== run;
    setError(null);
    const pairings = t.configJson?.pairings ?? [];
    try {
      for (const [index, p] of pairings.entries()) {
        if (t.configJson?.results?.[index]) continue;
        const title = `Game ${index + 1} of ${pairings.length}: ${competitorLabel(p.whiteModelId)} vs ${competitorLabel(p.blackModelId)}`;
        setLive({ id: t.id, title, fen: START_FEN });
        const outcome = await runLabBattle({
          white: p.whiteModelId,
          black: p.blackModelId,
          movetimeMs,
          isStopped: stopped,
          onMove: ({ chess }) => setLive({ id: t.id, title, fen: chess.fen() }),
        });
        if (!outcome || stopped()) return;
        await apiFetch(`/api/lab/tournaments/${t.id}/games`, {
          method: "POST",
          body: JSON.stringify({ index, pgn: outcome.pgn, result: outcome.result, resultReason: outcome.reason }),
        });
        await loadTournaments();
      }
    } catch (err) {
      if (!stopped()) setError(err instanceof Error ? err.message : "The tournament stopped");
    }
    if (!stopped()) setLive(null);
  };

  const previewPairings = generateRoundRobinPairings(selected, doubleRR);

  const toggle = (id: string) => {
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
      await loadTournaments();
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
              {LAB_COMPETITORS.map((id) => {
                const available = isAvailable(id, health);
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={!available}
                    onClick={() => toggle(id)}
                    className={`rounded-xl border px-2.5 py-1.5 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                      selected.includes(id)
                        ? "border-cyan-400/50 bg-cyan-400/15 text-white"
                        : "border-white/10 bg-white/5 text-slate-400"
                    }`}
                  >
                    {competitorLabel(id)}
                    {!available && " (not set up)"}
                  </button>
                );
              })}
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
              <div key={idx} className="flex justify-between gap-3 rounded-lg bg-slate-950/60 px-2.5 py-1.5">
                <span className="text-slate-400">R{p.round}</span>
                <span className="text-right font-bold text-white">
                  {competitorLabel(p.whiteModelId)} (W) vs {competitorLabel(p.blackModelId)} (B)
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-4 lg:col-span-7">
        <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-black text-white">Lab Tournaments</h2>
            <label className="text-xs text-slate-400">
              Think time
              <select
                value={movetimeMs}
                disabled={live !== null}
                onChange={(e) => setMovetimeMs(Number(e.target.value))}
                className="ml-1.5 rounded-lg border border-white/15 bg-slate-900 px-2 py-1 text-xs text-white"
              >
                <option value={100}>100 ms / move</option>
                <option value={150}>150 ms / move</option>
                <option value={400}>400 ms / move</option>
                <option value={1000}>1000 ms / move</option>
              </select>
            </label>
          </div>
          {live && (
            <div className="mb-4 space-y-2 rounded-xl border border-cyan-400/30 bg-cyan-400/5 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-cyan-200">
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> {live.title}
                </span>
                <button
                  type="button"
                  onClick={stopRun}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-white hover:bg-white/20"
                >
                  <Square className="h-3 w-3" /> Stop
                </button>
              </div>
              <div className="mx-auto max-w-[320px]">
                <Chess7Board fen={live.fen} movableColor="none" premovable={false} />
              </div>
              <p className="text-center text-[11px] text-slate-400">
                Games run in this tab. Keep it open; finished games are saved.
              </p>
            </div>
          )}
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
                      {t.format.replace("_", " ")} • {t.status}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-300">
                    {[...(t.players ?? [])].sort((a, b) => b.score - a.score).map((p) => (
                      <span key={p.modelId} className="rounded-lg bg-slate-950/70 px-2 py-1">
                        {competitorLabel(p.modelId)}: {p.score} pts ({p.wins}W-{p.draws}D-{p.losses}L)
                      </span>
                    ))}
                  </div>
                  {(t.configJson?.pairings?.length ?? 0) > 0 && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span>
                        {Object.keys(t.configJson?.results ?? {}).length} of {t.configJson!.pairings!.length} games played
                      </span>
                      {t.status !== "COMPLETED" && (!t.createdBy || t.createdBy === user?.id) && (
                        <button
                          type="button"
                          disabled={live !== null}
                          onClick={() => void runTournament(t)}
                          className="inline-flex items-center gap-1 rounded-lg bg-cyan-400 px-3 py-1.5 font-black text-slate-950 hover:bg-cyan-300 disabled:opacity-50"
                        >
                          <Play className="h-3 w-3" /> {t.status === "LIVE" ? "Continue" : "Run"}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
