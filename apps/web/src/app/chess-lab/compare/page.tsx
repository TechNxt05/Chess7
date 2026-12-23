"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Chess } from "chess.js";
import { getLegalDestsMap } from "@chess7/chess-engine";
import { summarizeComparison } from "@chess7/evaluation";
import type { LabModelAnalysisResult, LabModelId } from "@chess7/shared-types";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  GitCompare,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { Chess7Board } from "@/components/Chess7Board";
import { apiFetch } from "@/lib/api";
import { isAvailable, useLabAvailability } from "@/lib/labBattle";
import { runBrowserStockfishLab } from "@/lib/labClientAnalysis";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

const SAMPLE_POSITIONS = [
  {
    label: "Starting Position",
    fen: START_FEN,
  },
  {
    label: "Ruy Lopez (Morphy Defense)",
    fen: "r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 4",
  },
  {
    label: "Sicilian Najdorf",
    fen: "rnbqkb1r/1p2pppp/p2p1n2/8/3NP3/2N5/PPP2PPP/R1BQKB1R w KQkq - 0 6",
  },
  {
    label: "Tactical Sacrifice Test",
    fen: "r1bq1rk1/ppp2ppp/2n2n2/3pp3/1bP5/2NP1NP1/PP2PPBP/R1BQ1RK1 w - - 0 8",
  },
];

const MODEL_OPTIONS: Array<{ id: LabModelId; label: string; brush: string; colorClass: string }> = [
  { id: "stockfish-wasm", label: "Stockfish 19 (WASM)", brush: "yellow", colorClass: "text-amber-300" },
  { id: "lichess-cloud", label: "Lichess Cloud", brush: "blue", colorClass: "text-cyan-300" },
  { id: "laya", label: "Laya (Open-Source)", brush: "green", colorClass: "text-emerald-300" },
  { id: "jev", label: "Jev (System-1)", brush: "red", colorClass: "text-rose-300" },
  { id: "stockfish-native", label: "Stockfish 19 (Worker)", brush: "yellow", colorClass: "text-amber-200" },
  { id: "lc0", label: "Lc0 (Neural)", brush: "blue", colorClass: "text-sky-300" },
  { id: "maia", label: "Maia (Human NN)", brush: "green", colorClass: "text-teal-300" },
  { id: "berserk", label: "Berserk UCI", brush: "red", colorClass: "text-orange-300" },
];

export default function ChessLabComparePage() {
  const [fen, setFen] = useState(START_FEN);
  const [fenInput, setFenInput] = useState(START_FEN);
  const [pgnInput, setPgnInput] = useState("");
  const [selectedModels, setSelectedModels] = useState<LabModelId[]>([
    "stockfish-wasm",
    "lichess-cloud",
  ]);
  const health = useLabAvailability();
  const [movetimeMs, setMovetimeMs] = useState(700);
  const [guessMode, setGuessMode] = useState(false);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [userGuess, setUserGuess] = useState<{ uci: string; san: string } | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [results, setResults] = useState<LabModelAnalysisResult[]>([]);
  const [error, setError] = useState<string | null>(null);

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess(START_FEN);
    }
  }, [fen]);

  const dests = useMemo(() => getLegalDestsMap("standard", chess.fen()), [chess]);

  const summary = useMemo(
    () => (results.length > 0 ? summarizeComparison(chess.fen(), results) : null),
    [chess, results]
  );

  const arrows = useMemo(() => {
    const brushByModel = new Map(MODEL_OPTIONS.map((m) => [m.id, m.brush]));
    return results
      .filter((r) => r.status === "OK" && r.selectedMoveUci && r.selectedMoveUci.length >= 4)
      .map((r) => ({
        orig: r.selectedMoveUci!.slice(0, 2),
        dest: r.selectedMoveUci!.slice(2, 4),
        brush: brushByModel.get(r.modelId) ?? "green",
      }));
  }, [results]);

  const toggleModel = (id: LabModelId) => {
    setSelectedModels((prev) =>
      prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]
    );
  };

  const applyFen = (nextFen: string) => {
    try {
      const c = new Chess(nextFen.trim());
      setFen(c.fen());
      setFenInput(c.fen());
      setResults([]);
      setUserGuess(null);
      setError(null);
    } catch {
      setError("Invalid FEN string");
    }
  };

  const applyPgn = () => {
    try {
      const c = new Chess();
      c.loadPgn(pgnInput);
      setFen(c.fen());
      setFenInput(c.fen());
      setResults([]);
      setUserGuess(null);
      setError(null);
    } catch {
      setError("Invalid PGN");
    }
  };

  const runComparison = async () => {
    if (selectedModels.length === 0) {
      setError("Select at least one model to compare.");
      return;
    }
    setAnalyzing(true);
    setError(null);

    try {
      const includesWasm = selectedModels.includes("stockfish-wasm");
      const serverModels = selectedModels.filter((m) => m !== "stockfish-wasm");

      const [wasmRes, serverRes] = await Promise.all([
        includesWasm
          ? runBrowserStockfishLab({ fen: chess.fen(), movetimeMs, multiPv: 3 })
          : Promise.resolve(null),
        serverModels.length > 0
          ? apiFetch<{ results: LabModelAnalysisResult[] }>("/api/lab/compare", {
              method: "POST",
              body: JSON.stringify({
                fen: chess.fen(),
                modelIds: serverModels,
                movetimeMs,
                multiPv: 3,
              }),
            }).catch((err) => ({
              results: serverModels.map(
                (id): LabModelAnalysisResult => ({
                  modelId: id,
                  modelName: id,
                  category: "SEARCH_ENGINE",
                  status: "ERROR",
                  selectedMoveUci: null,
                  selectedMoveSan: null,
                  candidates: [],
                  cp: null,
                  mate: null,
                  winPctWhite: null,
                  depth: null,
                  nodes: null,
                  nps: null,
                  latencyMs: 0,
                  costUsd: null,
                  error: err instanceof Error ? err.message : "API request failed",
                })
              ),
            }))
          : Promise.resolve({ results: [] }),
      ]);

      const combined: LabModelAnalysisResult[] = [];
      if (wasmRes) combined.push(wasmRes);
      combined.push(...serverRes.results);
      setResults(combined);
      if (summarizeComparison(chess.fen(), combined).hasDisagreement) {
        // For the Disagreement Explorer. The comparison itself does not depend on it.
        void apiFetch("/api/lab/disagreements", {
          method: "POST",
          body: JSON.stringify({ fen: chess.fen(), results: combined }),
        }).catch(() => undefined);
      }
    } finally {
      setAnalyzing(false);
    }
  };

  const handleBoardMove = (from: string, to: string, promotion?: "q" | "r" | "b" | "n") => {
    const clone = new Chess(chess.fen());
    try {
      const move = clone.move({ from, to, promotion: promotion ?? "q" });
      if (!move) return;
      const uci = `${move.from}${move.to}${move.promotion ?? ""}`;
      if (guessMode) {
        setUserGuess({ uci, san: move.san });
        return;
      }
      setFen(clone.fen());
      setFenInput(clone.fen());
      setResults([]);
    } catch {
      // illegal move
    }
  };

  const matchingModels = useMemo(() => {
    if (!userGuess) return [];
    return results.filter((r) => r.status === "OK" && r.selectedMoveUci === userGuess.uci);
  }, [results, userGuess]);

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left: Interactive Board + Inputs */}
      <div className="space-y-4 lg:col-span-5">
        <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-black uppercase tracking-wider text-cyan-300">
              {chess.turn() === "w" ? "White to move" : "Black to move"}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setGuessMode((g) => !g);
                  setUserGuess(null);
                }}
                className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-[11px] font-bold transition ${
                  guessMode
                    ? "bg-amber-400 text-slate-950"
                    : "border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10"
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                {guessMode ? "Guess Mode ON" : "Guess AI's Mind"}
              </button>
              <button
                type="button"
                onClick={() => setShowHeatmap((h) => !h)}
                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-bold ${
                  showHeatmap
                    ? "border-cyan-400 bg-cyan-400/20 text-cyan-200"
                    : "border-white/15 bg-white/5 text-slate-300 hover:bg-white/10"
                }`}
              >
                {showHeatmap ? "Heatmap: ON" : "Heatmap"}
              </button>
              <Link
                href={`/play?mode=bot&fen=${encodeURIComponent(chess.fen())}`}
                className="inline-flex items-center gap-1 rounded-xl border border-emerald-400/35 bg-emerald-400/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-400/25"
              >
                Play vs Bot →
              </Link>
              <button
                type="button"
                onClick={() => applyFen(START_FEN)}
                className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-bold text-slate-300 hover:bg-white/10"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </button>
            </div>
          </div>

          <Chess7Board
            fen={chess.fen()}
            turnColor={chess.turn() === "w" ? "white" : "black"}
            movableColor={chess.turn() === "w" ? "white" : "black"}
            dests={dests}
            arrows={arrows}
            showHeatmap={showHeatmap}
            onMove={handleBoardMove}
            premovable={false}
          />

          {guessMode && (
            <div className="mt-3 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-xs text-amber-200">
              {userGuess ? (
                <div>
                  You guessed <strong>{userGuess.san}</strong>.{" "}
                  {results.length === 0
                    ? "Click Analyse Models to see which AIs agree!"
                    : matchingModels.length > 0
                      ? `Matches: ${matchingModels.map((m) => m.modelName).join(", ")}`
                      : "No active AI chose this exact move."}
                </div>
              ) : (
                "Play your intuition move on the board without changing the position, then compare with the models."
              )}
            </div>
          )}
        </div>

        {/* Position Loaders */}
        <div className="space-y-3 rounded-2xl border border-white/10 bg-white/5 p-4">
          <div className="text-xs font-black uppercase tracking-wider text-slate-300">
            Load Position
          </div>
          <div className="flex flex-wrap gap-1.5">
            {SAMPLE_POSITIONS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => applyFen(p.fen)}
                className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] font-bold text-slate-300 hover:bg-white/10"
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex gap-2">
            <input
              value={fenInput}
              onChange={(e) => setFenInput(e.target.value)}
              placeholder="Paste FEN..."
              className="w-full rounded-xl border border-white/15 bg-slate-950 px-3 py-1.5 text-xs text-white"
            />
            <button
              type="button"
              onClick={() => applyFen(fenInput)}
              className="shrink-0 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/20"
            >
              Load FEN
            </button>
          </div>

          <div className="flex gap-2">
            <input
              value={pgnInput}
              onChange={(e) => setPgnInput(e.target.value)}
              placeholder="Paste PGN..."
              className="w-full rounded-xl border border-white/15 bg-slate-950 px-3 py-1.5 text-xs text-white"
            />
            <button
              type="button"
              onClick={applyPgn}
              className="shrink-0 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/20"
            >
              Load PGN
            </button>
          </div>
        </div>
      </div>

      {/* Right: Model Selection + Concurrent Comparison Results */}
      <div className="space-y-4 lg:col-span-7">
        <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-black text-white">
              <GitCompare className="h-4 w-4 text-cyan-400" />
              Select AI Systems to Compare
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs text-slate-400">
                Budget (ms):
                <select
                  value={movetimeMs}
                  onChange={(e) => setMovetimeMs(Number(e.target.value))}
                  className="ml-1.5 rounded-lg border border-white/15 bg-slate-900 px-2 py-1 text-xs text-white"
                >
                  <option value={400}>400ms</option>
                  <option value={700}>700ms</option>
                  <option value={1500}>1500ms</option>
                  <option value={3000}>3000ms</option>
                </select>
              </label>
              <button
                type="button"
                disabled={analyzing}
                onClick={runComparison}
                className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-400 px-4 py-2 text-xs font-black text-slate-950 hover:bg-cyan-300 disabled:opacity-60"
              >
                {analyzing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                {analyzing ? "Analyzing..." : "Analyse Models"}
              </button>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {MODEL_OPTIONS.map((m) => {
              const checked = selectedModels.includes(m.id);
              const available = isAvailable(m.id, health);
              return (
                <button
                  key={m.id}
                  type="button"
                  disabled={!available}
                  title={health?.[m.id]?.reason}
                  onClick={() => toggleModel(m.id)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                    checked
                      ? "border-cyan-400/50 bg-cyan-400/15 text-white"
                      : "border-white/10 bg-white/5 text-slate-400 hover:bg-white/10"
                  }`}
                >
                  <span className={m.colorClass}>●</span> {m.label}
                  {!available && " (not set up)"}
                </button>
              );
            })}
          </div>

          {error && (
            <div className="mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}
        </div>

        {/* Consensus Banner */}
        {summary && (
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-white/10 bg-white/5 p-3">
              <div className="text-[11px] font-bold uppercase text-slate-400">Majority Choice</div>
              <div className="mt-1 text-lg font-black text-white">
                {results.find((r) => r.selectedMoveUci === summary.consensusMoveUci)?.selectedMoveSan ?? "—"}
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 p-3">
              <div className="text-[11px] font-bold uppercase text-slate-400">Disagreement</div>
              <div className="mt-1 flex items-center gap-1.5 text-sm font-black">
                {summary.hasDisagreement ? (
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <AlertTriangle className="h-4 w-4" /> {summary.uniqueMoveCount} Unique Moves
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" /> Unanimous
                  </span>
                )}
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 p-3">
              <div className="text-[11px] font-bold uppercase text-slate-400">Eval Spread</div>
              <div className="mt-1 text-lg font-black text-white">
                {summary.maxEvalDeltaCp !== null ? `${summary.maxEvalDeltaCp} cp` : "—"}
              </div>
            </div>
          </div>
        )}

        {/* Per-Model Cards */}
        <div className="space-y-3">
          {results.length === 0 && !analyzing && (
            <div className="rounded-2xl border border-dashed border-white/15 p-8 text-center text-xs text-slate-400">
              Click <strong>Analyse Models</strong> to run concurrent evaluation and view side-by-side recommendations.
            </div>
          )}

          {results.map((r) => (
            <div
              key={r.modelId}
              className="rounded-2xl border border-white/10 bg-slate-950/70 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-black text-white">{r.modelName}</span>
                    <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-slate-300">
                      {r.category.replace("_", " ")}
                    </span>
                  </div>
                </div>

                {r.status === "OK" ? (
                  <div className="flex items-center gap-3">
                    <span className="rounded-xl bg-cyan-400/20 px-3 py-1 text-sm font-black text-cyan-200">
                      {r.selectedMoveSan ?? r.selectedMoveUci}
                    </span>
                    <span className="text-xs text-slate-400">{r.latencyMs} ms</span>
                  </div>
                ) : (
                  <span className="rounded-full bg-slate-500/20 px-2.5 py-0.5 text-[10px] font-bold text-slate-300">
                    {r.status}
                  </span>
                )}
              </div>

              {r.status === "OK" ? (
                <div className="mt-3 grid gap-2 text-xs sm:grid-cols-4">
                  <div className="rounded-lg bg-white/5 px-2.5 py-1.5">
                    <div className="text-[10px] text-slate-400">
                      {r.category === "DECISION_MODEL" ? "Preference" : "Chess Eval"}
                    </div>
                    <div className="font-bold text-white">
                      {r.category === "DECISION_MODEL"
                        ? r.candidates[0]?.preferenceProb != null
                          ? `${Math.round(r.candidates[0].preferenceProb * 100)}%`
                          : "Selected"
                        : r.mate !== null
                          ? `M${r.mate}`
                          : r.cp !== null
                            ? `${r.cp >= 0 ? "+" : ""}${(r.cp / 100).toFixed(2)}`
                            : "—"}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white/5 px-2.5 py-1.5">
                    <div className="text-[10px] text-slate-400">Depth / Nodes</div>
                    <div className="font-bold text-white">
                      {r.depth ? `d${r.depth}` : "—"} {r.nodes ? `• ${(r.nodes / 1000).toFixed(0)}k` : ""}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white/5 px-2.5 py-1.5 sm:col-span-2">
                    <div className="text-[10px] text-slate-400">Top Candidates / PV</div>
                    <div className="truncate font-mono text-[11px] text-slate-200">
                      {r.candidates
                        .slice(0, 3)
                        .map((c) =>
                          c.preferenceProb != null
                            ? `${c.san} (${Math.round(c.preferenceProb * 100)}%)`
                            : c.pvSan?.slice(0, 4).join(" ") || c.san
                        )
                        .join("  |  ") || "—"}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-400">
                  <Sparkles className="h-3.5 w-3.5 text-slate-500" />
                  {r.error || "Model unavailable"}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
