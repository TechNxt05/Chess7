"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { TIME_CONTROL_PRESETS, VARIANT_META, type ChessVariant } from "@chess7/chess-engine";
import { Trophy, Users } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { apiFetch } from "@/lib/api";
import { getChess7Socket } from "@/lib/socket";

interface TournamentRow {
  id: string;
  name: string;
  format: string;
  variant: string;
  baseSeconds: number;
  incrementSeconds: number;
  rounds: number;
  round: number;
  status: "UPCOMING" | "LIVE" | "COMPLETED";
  createdBy: string | null;
  playerCount: number;
  players: Array<{ name: string; userId: string | null; score: number; wins: number }>;
  games: Array<{
    round: number;
    gameId: string | null;
    white: string;
    black: string | null;
    result: string | null;
  }>;
}

const FORMAT_LABEL: Record<string, string> = {
  SWISS: "Swiss",
  ARENA: "Arena",
  ROUND_ROBIN: "Round Robin",
};
const PRESETS = TIME_CONTROL_PRESETS.filter((p) => !p.isArmageddon);
const FIELD = "rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white outline-none";

export default function TournamentsPage() {
  const { user, loading: authLoading } = useAuth();
  const [list, setList] = useState<TournamentRow[] | null>(null);
  const [name, setName] = useState("");
  const [format, setFormat] = useState("SWISS");
  const [variant, setVariant] = useState<ChessVariant>("standard");
  const [presetId, setPresetId] = useState("5+3");
  const [rounds, setRounds] = useState(5);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () =>
      apiFetch<{ tournaments: TournamentRow[] }>("/api/tournaments")
        .then((res) => setList(res.tournaments))
        .catch((err) => {
          setList((prev) => prev ?? []);
          setError(err instanceof Error ? err.message : "Could not load tournaments");
        }),
    []
  );

  useEffect(() => {
    void load();
    const socket = getChess7Socket();
    const watch = () => {
      socket.emit("tournaments:watch");
      void load();
    };
    const onUpdate = ({ tournament }: { tournament: TournamentRow }) =>
      setList((prev) => {
        if (!prev) return [tournament];
        return prev.some((t) => t.id === tournament.id)
          ? prev.map((t) => (t.id === tournament.id ? tournament : t))
          : [tournament, ...prev];
      });
    if (socket.connected) socket.emit("tournaments:watch");
    socket.on("connect", watch);
    socket.on("tournament:update", onUpdate);
    return () => {
      socket.emit("tournaments:unwatch");
      socket.off("connect", watch);
      socket.off("tournament:update", onUpdate);
    };
  }, [load]);

  const act = async (path: string, body?: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(path, { method: "POST", ...(body ? { body: JSON.stringify(body) } : {}) });
      await load();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const preset = PRESETS.find((p) => p.id === presetId) ?? PRESETS[0]!;
    const ok = await act("/api/tournaments", {
      name: name.trim(),
      format,
      variant,
      rounds,
      baseSeconds: preset.baseSeconds,
      incrementSeconds: preset.incrementSeconds,
    });
    if (ok) setName("");
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div>
        <h1 className="text-2xl font-black text-white">Chess7 Tournaments</h1>
        <p className="text-xs text-slate-400">
          Swiss, Arena &amp; Round-Robin events. When a round starts, you are taken to your game.
        </p>
      </div>

      {user ? (
        <form
          onSubmit={handleCreate}
          className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4"
        >
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            required
            aria-label="Tournament name"
            placeholder="Tournament Name (e.g. Dhoni #7 Blitz Cup)"
            className={`min-w-48 flex-1 ${FIELD}`}
          />
          <select value={format} onChange={(e) => setFormat(e.target.value)} aria-label="Format" className={FIELD}>
            <option value="SWISS">Swiss System</option>
            <option value="ARENA">Arena</option>
            <option value="ROUND_ROBIN">Round Robin</option>
          </select>
          <select
            value={variant}
            onChange={(e) => setVariant(e.target.value as ChessVariant)}
            aria-label="Variant"
            className={FIELD}
          >
            {(Object.keys(VARIANT_META) as ChessVariant[]).map((v) => (
              <option key={v} value={v}>
                {VARIANT_META[v].label}
              </option>
            ))}
          </select>
          <select
            value={presetId}
            onChange={(e) => setPresetId(e.target.value)}
            aria-label="Time control"
            className={FIELD}
          >
            {PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
          {format !== "ROUND_ROBIN" && (
            <label className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
              Rounds
              <input
                type="number"
                min={1}
                max={15}
                value={rounds}
                onChange={(e) => setRounds(Number(e.target.value) || 1)}
                className={`w-16 ${FIELD}`}
              />
            </label>
          )}
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-slate-950 disabled:opacity-60"
          >
            + Host Tournament
          </button>
        </form>
      ) : (
        !authLoading && (
          <p className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-xs text-slate-300">
            <Link href="/login?next=/tournaments" className="font-bold text-amber-300 underline">
              Sign in
            </Link>{" "}
            to host or join a tournament.
          </p>
        )
      )}

      {error && (
        <p role="alert" className="rounded-xl bg-rose-500/20 px-4 py-2 text-xs font-bold text-rose-200">
          {error}
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {list === null ? (
          <p className="text-xs text-slate-400">Loading tournaments...</p>
        ) : list.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/15 p-8 text-center text-xs text-slate-400 md:col-span-2">
            No tournaments hosted yet.
          </div>
        ) : (
          list.map((t) => {
            const joined = Boolean(user && t.players.some((p) => p.userId === user.id));
            const isHost = Boolean(user && (t.createdBy ? t.createdBy === user.id : joined));
            const current = t.games.filter((g) => g.round === t.round);
            return (
              <div key={t.id} className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="rounded-full bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-300">
                      {FORMAT_LABEL[t.format] ?? t.format} •{" "}
                      {VARIANT_META[t.variant as ChessVariant]?.label ?? t.variant} •{" "}
                      {Math.floor(t.baseSeconds / 60)}+{t.incrementSeconds}
                    </span>
                    <h2 className="mt-1.5 flex items-center gap-1.5 text-base font-black text-white">
                      <Trophy className="h-4 w-4 shrink-0 text-amber-400" />
                      <span className="truncate">{t.name}</span>
                    </h2>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-400">
                      <Users className="h-3.5 w-3.5" /> {t.playerCount} players •{" "}
                      {t.status === "UPCOMING"
                        ? "Waiting to start"
                        : t.status === "LIVE"
                          ? `Round ${t.round} of ${t.rounds}`
                          : "Finished"}
                    </p>
                  </div>
                  {user && t.status === "UPCOMING" && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void act(`/api/tournaments/${t.id}/${joined ? "leave" : "join"}`)}
                        className={`rounded-xl px-3 py-1.5 text-xs font-black disabled:opacity-60 ${
                          joined ? "bg-white/10 text-slate-200" : "bg-amber-400 text-slate-950"
                        }`}
                      >
                        {joined ? "Leave" : "Join"}
                      </button>
                      {isHost && (
                        <button
                          type="button"
                          disabled={busy || t.playerCount < 2}
                          title={t.playerCount < 2 ? "At least 2 players are needed" : undefined}
                          onClick={() => void act(`/api/tournaments/${t.id}/start`)}
                          className="rounded-xl bg-emerald-400 px-3 py-1.5 text-xs font-black text-slate-950 disabled:opacity-60"
                        >
                          Start
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {t.players.length > 0 && (
                  <ol className="space-y-1 text-xs">
                    {t.players.slice(0, 10).map((p, i) => (
                      <li key={p.userId ?? `${p.name}-${i}`} className="flex justify-between rounded-lg bg-slate-950/50 px-3 py-1.5">
                        <span className="font-bold text-white">
                          {i + 1}. {p.name}
                        </span>
                        {t.status !== "UPCOMING" && <span className="font-mono text-amber-300">{p.score}</span>}
                      </li>
                    ))}
                    {t.players.length > 10 && (
                      <li className="px-3 text-slate-400">and {t.players.length - 10} more</li>
                    )}
                  </ol>
                )}

                {current.length > 0 && (
                  <div className="space-y-1 text-xs">
                    <p className="font-bold text-slate-400">Round {t.round} games</p>
                    {current.map((g, i) => (
                      <div key={g.gameId ?? i} className="flex items-center justify-between gap-2 px-3">
                        <span className="truncate text-slate-200">
                          {g.black ? `${g.white} vs ${g.black}` : `${g.white} has a bye`}
                        </span>
                        {g.gameId && (
                          <Link href={`/game/${g.gameId}`} className="shrink-0 font-bold text-amber-300 hover:underline">
                            {g.result ?? "Open"}
                          </Link>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
