"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Chess } from "chess.js";
import { getLegalDestsMap } from "@chess7/chess-engine";
import {
  CheckCircle2,
  Cpu,
  Lightbulb,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { Chess7Board, type SquareBadge } from "@/components/Chess7Board";
import { useChess7Theme } from "@/components/ThemeContext";
import { apiFetch } from "@/lib/api";
import { parsePgnToDnaGames, type DnaGameInput } from "@/lib/chessDna";
import {
  generatePersonalPuzzles,
  type GeneratedPersonalPuzzle,
} from "@/lib/personalPuzzleGenerator";
import { playChessSound } from "@/lib/sound";

export interface SavedPersonalPuzzle extends GeneratedPersonalPuzzle {
  id: string;
  attempts: number;
  solvedCount: number;
  lastSolvedAt?: string | null;
}

export function PersonalPuzzlesPanel() {
  const { user } = useAuth();
  const { soundPack } = useChess7Theme();

  const [personalPuzzles, setPersonalPuzzles] = useState<SavedPersonalPuzzle[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [fen, setFen] = useState(new Chess().fen());
  const [step, setStep] = useState(0);
  const [status, setStatus] = useState<"READY" | "SOLVING" | "SOLVED" | "WRONG">("READY");
  const [lastMove, setLastMove] = useState<[string, string] | undefined>(undefined);
  const [squareBadge, setSquareBadge] = useState<SquareBadge | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [isReplying, setIsReplying] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [progress, setProgress] = useState<{
    checked: number;
    total: number;
    accepted: number;
    rejected: number;
  } | null>(null);
  const [showPgnBox, setShowPgnBox] = useState(false);
  const [pgnInput, setPgnInput] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadPuzzleOnBoard = useCallback((p: SavedPersonalPuzzle | undefined) => {
    if (!p) return;
    setFen(p.fen);
    setStep(0);
    setStatus("READY");
    setLastMove(undefined);
    setSquareBadge(null);
    setShowHint(false);
    setIsReplying(false);
  }, []);

  const fetchPersonalPuzzles = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch<{ puzzles: SavedPersonalPuzzle[] }>("/api/puzzles/personal");
      const list = res.puzzles ?? [];
      setPersonalPuzzles(list);
      if (list[0]) {
        loadPuzzleOnBoard(list[0]);
        setActiveIdx(0);
      }
    } catch {
      // ignore
    }
  }, [user, loadPuzzleOnBoard]);

  useEffect(() => {
    void fetchPersonalPuzzles();
  }, [fetchPersonalPuzzles]);

  const runGeneratorOnGames = async (games: DnaGameInput[]) => {
    if (games.length === 0) {
      setErrorMsg("No completed games found. Play a game or paste PGNs to extract personal puzzles.");
      return;
    }
    setGenerating(true);
    setErrorMsg(null);
    setNotice(null);
    setProgress({ checked: 0, total: 0, accepted: 0, rejected: 0 });

    try {
      const result = await generatePersonalPuzzles(games, {
        maxCandidates: 16,
        onProgress: (p) => setProgress(p),
      });

      if (result.puzzles.length === 0) {
        setNotice(
          `Checked ${result.checked} positions with Stockfish 19 WASM: 0 unambiguous missed tactics found (${result.rejected} ambiguous or best-move positions rejected).`
        );
        return;
      }

      if (user) {
        const saved = await apiFetch<{
          insertedCount: number;
          skipped: number;
        }>("/api/puzzles/personal", {
          method: "POST",
          body: JSON.stringify({ puzzles: result.puzzles }),
        });
        setNotice(
          `Stockfish verified ${result.puzzles.length} puzzle(s) (${result.rejected} rejected as ambiguous/played-best). Saved ${saved.insertedCount} new puzzle(s) to your collection.`
        );
        await fetchPersonalPuzzles();
      } else {
        const localMapped: SavedPersonalPuzzle[] = result.puzzles.map((p, i) => ({
          ...p,
          id: `local-pp-${Date.now()}-${i}`,
          attempts: 0,
          solvedCount: 0,
        }));
        setPersonalPuzzles((prev) => [...localMapped, ...prev]);
        loadPuzzleOnBoard(localMapped[0]);
        setActiveIdx(0);
        setNotice(
          `Generated ${localMapped.length} Stockfish-verified puzzle(s) locally. Log in to save them permanently.`
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to generate puzzles.");
    } finally {
      setGenerating(false);
    }
  };

  const handleGenerateFromMyGames = async () => {
    if (!user) {
      setErrorMsg("Please log in to load your completed games, or paste a PGN below.");
      return;
    }
    try {
      const res = await apiFetch<{ games: DnaGameInput[] }>("/api/dna/games");
      await runGeneratorOnGames((res.games ?? []).slice(0, 12));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not fetch your games.");
    }
  };

  const handleGenerateFromPgn = async () => {
    const parsed = parsePgnToDnaGames(pgnInput, user?.username);
    if (parsed.length === 0) {
      setErrorMsg("No valid PGN games found.");
      return;
    }
    setShowPgnBox(false);
    setPgnInput("");
    await runGeneratorOnGames(parsed);
  };

  const cur = personalPuzzles[activeIdx];

  const recordAttempt = async (id: string, solved: boolean) => {
    if (!user || id.startsWith("local-pp-")) return;
    try {
      const res = await apiFetch<{ puzzle: SavedPersonalPuzzle }>(
        `/api/puzzles/personal/${id}/attempt`,
        {
          method: "POST",
          body: JSON.stringify({ solved }),
        }
      );
      if (res.puzzle) {
        setPersonalPuzzles((prev) =>
          prev.map((p) => (p.id === id ? res.puzzle : p))
        );
      }
    } catch {
      // ignore
    }
  };

  const handleDelete = async (id: string) => {
    if (user && !id.startsWith("local-pp-")) {
      try {
        await apiFetch(`/api/puzzles/personal/${id}`, { method: "DELETE" });
      } catch {
        return;
      }
    }
    setPersonalPuzzles((prev) => {
      const next = prev.filter((p) => p.id !== id);
      if (next[0]) {
        setActiveIdx(0);
        loadPuzzleOnBoard(next[0]);
      }
      return next;
    });
  };

  const handleMove = (from: string, to: string, promotion?: "q" | "r" | "b" | "n") => {
    if (!cur || status === "SOLVED" || isReplying) return;
    const expected = cur.solutionUci[step];
    const played = `${from}${to}${promotion ?? ""}`;
    const prevFen = fen;
    const prevLastMove = lastMove;

    if (expected && (played === expected || `${from}${to}` === expected.slice(0, 4))) {
      const c = new Chess(fen);
      try {
        c.move({
          from,
          to,
          promotion: promotion ?? (expected.length > 4 ? (expected[4] as "q" | "r" | "b" | "n") : undefined),
        });
      } catch {
        return;
      }
      playChessSound("capture", soundPack);
      const afterFen = c.fen();
      setFen(afterFen);
      setLastMove([from, to]);
      setStatus("SOLVING");
      setShowHint(false);

      const nextStep = step + 1;
      setSquareBadge({
        square: to,
        symbol: nextStep >= cur.solutionUci.length ? "★" : "✓",
        label: nextStep >= cur.solutionUci.length ? "Solved" : "Correct",
        bgClass: "bg-[#81b64c] text-white",
      });

      if (nextStep >= cur.solutionUci.length) {
        setStatus("SOLVED");
        void recordAttempt(cur.id, true);
      } else {
        const oppUci = cur.solutionUci[nextStep]!;
        setIsReplying(true);
        setTimeout(() => {
          const reply = new Chess(afterFen);
          try {
            reply.move({
              from: oppUci.slice(0, 2),
              to: oppUci.slice(2, 4),
              promotion: oppUci.length > 4 ? (oppUci[4] as "q" | "r" | "b" | "n") : undefined,
            });
            playChessSound("move", soundPack);
            setFen(reply.fen());
            setLastMove([oppUci.slice(0, 2), oppUci.slice(2, 4)]);
            setSquareBadge(null);
            setStep(nextStep + 1);
            if (nextStep + 1 >= cur.solutionUci.length) {
              setStatus("SOLVED");
              void recordAttempt(cur.id, true);
            }
          } finally {
            setIsReplying(false);
          }
        }, 380);
      }
    } else {
      const wrong = new Chess(prevFen);
      try {
        wrong.move({ from, to, promotion });
      } catch {
        return;
      }
      setFen(wrong.fen());
      setLastMove([from, to]);
      setStatus("WRONG");
      setSquareBadge({
        square: to,
        symbol: "×",
        label: "Wrong move",
        bgClass: "bg-[#ca3431] text-white",
      });
      void recordAttempt(cur.id, false);
      setTimeout(() => {
        setFen(prevFen);
        setLastMove(prevLastMove);
        setSquareBadge(null);
        setStatus("READY");
      }, 650);
    }
  };

  const turnColor = cur ? (new Chess(fen).turn() === "w" ? "white" : "black") : "white";
  const orientation = cur ? (new Chess(cur.fen).turn() === "w" ? "white" : "black") : "white";
  const dests = cur && status !== "SOLVED" && !isReplying ? getLegalDestsMap("standard", fen) : undefined;

  return (
    <div className="space-y-5">
      {/* Generator Controls */}
      <div className="flex flex-col justify-between gap-4 rounded-3xl border border-white/10 bg-slate-900/70 p-5 sm:flex-row sm:items-center">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-cyan-500/15 px-2.5 py-0.5 text-[11px] font-black text-cyan-300">
            <Cpu className="h-3.5 w-3.5" />
            Stockfish 19 WASM MultiPV-Verified
          </div>
          <h2 className="mt-1.5 text-lg font-black text-white">
            Personal Missed-Tactics Puzzle Generator
          </h2>
          <p className="text-xs text-slate-400">
            Extracts missed tactics from your games, rejects ambiguous lines (PV1 vs PV2 &lt; 1.4 pawns), and validates every solution move.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={generating}
            onClick={() => setShowPgnBox((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-white/10"
          >
            <Upload className="h-3.5 w-3.5 text-cyan-400" />
            Paste PGN
          </button>
          <button
            type="button"
            disabled={generating}
            onClick={handleGenerateFromMyGames}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-slate-950 hover:bg-amber-300 disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {generating ? "Verifying with Stockfish..." : "Generate from My Games"}
          </button>
        </div>
      </div>

      {progress && generating && (
        <div className="rounded-2xl border border-cyan-500/25 bg-cyan-500/10 p-4 text-xs font-bold text-cyan-200">
          Analyzing candidate positions with Stockfish 19 MultiPV=3: {progress.checked}/{progress.total || "?"} checked ·{" "}
          <span className="text-emerald-300">{progress.accepted} verified</span> ·{" "}
          <span className="text-slate-400">{progress.rejected} rejected</span>
        </div>
      )}

      {notice && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs font-bold text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {notice}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs font-bold text-rose-300">
          {errorMsg}
        </div>
      )}

      {showPgnBox && (
        <div className="rounded-3xl border border-white/10 bg-slate-900/80 p-4 space-y-3">
          <textarea
            value={pgnInput}
            onChange={(e) => setPgnInput(e.target.value)}
            rows={4}
            placeholder="Paste single or multi-game PGN to extract missed tactics..."
            className="w-full rounded-2xl border border-white/10 bg-slate-950 p-3 font-mono text-xs text-slate-200 focus:border-cyan-400 focus:outline-none"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowPgnBox(false)}
              className="rounded-xl px-3 py-1.5 text-xs font-bold text-slate-400 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleGenerateFromPgn}
              className="rounded-xl bg-cyan-400 px-4 py-1.5 text-xs font-black text-slate-950 hover:bg-cyan-300"
            >
              Extract &amp; Verify Puzzles
            </button>
          </div>
        </div>
      )}

      {personalPuzzles.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-white/10 bg-slate-900/40 p-10 text-center text-xs text-slate-400">
          No personal puzzles saved yet. Click <b>Generate from My Games</b> or <b>Paste PGN</b> to build your custom tactical deck.
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Interactive Board */}
          <div className="lg:col-span-7 space-y-3">
            {cur && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-900/70 px-4 py-2.5 text-xs">
                  <div>
                    <span className="font-black text-white">{cur.title}</span>
                    <span className="ml-2 rounded bg-white/10 px-2 py-0.5 font-mono text-[11px] text-amber-300">
                      {cur.rating} · {cur.theme}
                    </span>
                  </div>
                  <div className="text-slate-400">
                    {orientation === "white" ? "White to move" : "Black to move"} · Played{" "}
                    <b className="text-rose-300">{cur.playedSan}</b>
                  </div>
                </div>

                <div className="mx-auto w-full max-w-[520px]">
                  <Chess7Board
                    fen={fen}
                    orientation={orientation}
                    turnColor={turnColor}
                    movableColor={turnColor}
                    dests={dests}
                    lastMove={lastMove}
                    squareBadge={squareBadge}
                    onMove={handleMove}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-900/70 p-3 text-xs">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => loadPuzzleOnBoard(cur)}
                      className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-1.5 font-bold text-slate-200 hover:bg-white/20"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Retry
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowHint((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-xl bg-amber-400/15 px-3 py-1.5 font-bold text-amber-300 hover:bg-amber-400/25"
                    >
                      <Lightbulb className="h-3.5 w-3.5" /> Hint
                    </button>
                  </div>
                  <div className="font-bold">
                    {status === "SOLVED" ? (
                      <span className="text-emerald-400">✓ Solved! {cur.explanation}</span>
                    ) : showHint ? (
                      <span className="text-amber-300">
                        Try moving from {cur.solutionUci[step]?.slice(0, 2).toUpperCase()} ({cur.solutionSan[step]})
                      </span>
                    ) : (
                      <span className="text-slate-400">Source: {cur.sourceLabel}</span>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Saved Personal Puzzles List */}
          <div className="lg:col-span-5 space-y-2.5 max-h-[580px] overflow-y-auto pr-1">
            {personalPuzzles.map((p, i) => (
              <div
                key={p.id}
                className={`rounded-2xl border p-3.5 transition ${
                  i === activeIdx
                    ? "border-amber-400/50 bg-amber-400/10"
                    : "border-white/10 bg-slate-900/70 hover:bg-slate-900"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-black text-white">{p.title}</div>
                    <div className="text-[11px] text-slate-400">
                      {p.sourceLabel} · Played {p.playedSan} · Gap +{(p.evalGapCp / 100).toFixed(1)}
                    </div>
                  </div>
                  <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-[10px] font-black text-amber-300">
                    {p.rating}
                  </span>
                </div>
                <div className="mt-2.5 flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">
                    Solved {p.solvedCount}/{p.attempts} attempts
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveIdx(i);
                        loadPuzzleOnBoard(p);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 font-black text-slate-950 hover:bg-amber-300"
                    >
                      <Play className="h-3 w-3" /> Practice
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(p.id)}
                      className="rounded-lg bg-rose-500/15 p-1.5 text-rose-300 hover:bg-rose-500/30"
                      title="Delete puzzle"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
