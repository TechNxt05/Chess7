"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Chess } from "chess.js";
import { getLegalDestsMap } from "@chess7/chess-engine";
import type { LabModelAnalysisResult, LabModelId } from "@chess7/shared-types";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  Loader2,
  MessageSquareCode,
  Play,
  RotateCcw,
} from "lucide-react";
import { Chess7Board } from "@/components/Chess7Board";
import { runAiDebate, type DebateRecord } from "@/lib/aiDebate";
import { analyzeWithLabModel, isAvailable, useLabAvailability } from "@/lib/labBattle";
import { runBrowserStockfishLab } from "@/lib/labClientAnalysis";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const DEBATE_HISTORY_KEY = "chess7_lab_debates_v1";

const PRESETS = [
  { label: "Starting Position", fen: START_FEN },
  { label: "Ruy Lopez", fen: "r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 4" },
  { label: "Sicilian Najdorf", fen: "rnbqkb1r/1p2pppp/p2p1n2/8/3NP3/2N5/PPP2PPP/R1BQKB1R w KQkq - 0 6" },
  { label: "Tactical Sacrifice", fen: "r1bq1rk1/ppp2ppp/2n2n2/3pp3/1bP5/2NP1NP1/PP2PPBP/R1BQ1RK1 w - - 0 8" },
];

const DEBATE_MODELS: Array<{ id: string; label: string }> = [
  { id: "stockfish-wasm", label: "Stockfish 19 (WASM)" },
  { id: "stockfish-wasm:5", label: "Stockfish 19 (Skill 5)" },
  { id: "stockfish-wasm:0", label: "Stockfish 19 (Skill 0)" },
  { id: "lichess-cloud", label: "Lichess Cloud" },
  { id: "laya", label: "Laya (Decision)" },
  { id: "jev", label: "Jev (System-1)" },
  { id: "maia", label: "Maia (Human NN)" },
  { id: "berserk", label: "Berserk UCI" },
  { id: "lc0", label: "Lc0 (Neural)" },
];

export default function AiDebateArenaPage() {
  const [fen, setFen] = useState(PRESETS[1]!.fen);
  const [fenInput, setFenInput] = useState(PRESETS[1]!.fen);
  const [selectedModels, setSelectedModels] = useState<string[]>([
    "stockfish-wasm",
    "stockfish-wasm:0",
    "lichess-cloud",
  ]);
  const health = useLabAvailability();
  const [running, setRunning] = useState(false);
  const [record, setRecord] = useState<DebateRecord | null>(null);
  const [history, setHistory] = useState<DebateRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showHeatmap, setShowHeatmap] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(DEBATE_HISTORY_KEY);
      if (raw) setHistory(JSON.parse(raw) as DebateRecord[]);
    } catch {
      // ignore
    }
  }, []);

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  const dests = useMemo(() => getLegalDestsMap("standard", fen), [fen]);

  const toggleModel = (id: string) => {
    setSelectedModels((prev) =>
      prev.includes(id) ? (prev.length > 1 ? prev.filter((m) => m !== id) : prev) : [...prev, id]
    );
  };

  const handleBoardMove = (from: string, to: string, promotion?: "q" | "r" | "b" | "n") => {
    const next = new Chess(fen);
    try {
      const m = next.move({ from, to, promotion });
      if (m) {
        setFen(next.fen());
        setFenInput(next.fen());
        setRecord(null);
      }
    } catch {
      // ignore
    }
  };

  const startDebate = async () => {
    if (selectedModels.length === 0) return;
    setRunning(true);
    setError(null);

    try {
      const debate = await runAiDebate({
        fen,
        modelIds: selectedModels as LabModelId[],
        analyzeModelsFn: (targetFen, ids) =>
          Promise.all(
            ids.map((id) =>
              analyzeWithLabModel(id, { fen: targetFen, movetimeMs: 700, multiPv: 3 }).catch(
                (err): LabModelAnalysisResult => ({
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
                  error: err instanceof Error ? err.message : "No answer from the server",
                })
              )
            )
          ),
        verifyEngineFn: (targetFen) =>
          runBrowserStockfishLab({ fen: targetFen, movetimeMs: 1100, multiPv: 4 }),
      });

      setRecord(debate);
      setHistory((prev) => {
        const next = [debate, ...prev].slice(0, 12);
        try {
          localStorage.setItem(DEBATE_HISTORY_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run AI debate.");
    } finally {
      setRunning(false);
    }
  };

  const handleExportJson = () => {
    if (!record) return;
    const blob = new Blob([JSON.stringify(record, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${record.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-black text-white">
            <MessageSquareCode className="h-6 w-6 text-cyan-400" />
            AI Debate Arena
          </h1>
          <p className="text-xs text-slate-400">
            Round 1 Blind Proposals → Round 2 Cross-Model Re-evaluation → Round 3 Final Engine Verification.
          </p>
        </div>
        {record && (
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-bold text-white hover:bg-white/20"
          >
            <Download className="h-3.5 w-3.5 text-cyan-300" /> Export Debate JSON
          </button>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Board & Setup */}
        <div className="lg:col-span-5 space-y-4">
          <Chess7Board
            fen={fen}
            orientation={chess.turn() === "w" ? "white" : "black"}
            turnColor={chess.turn() === "w" ? "white" : "black"}
            movableColor={chess.turn() === "w" ? "white" : "black"}
            dests={dests}
            showHeatmap={showHeatmap}
            onMove={handleBoardMove}
          />

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowHeatmap((h) => !h)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                showHeatmap ? "bg-cyan-400 text-slate-950" : "bg-white/10 text-cyan-200 hover:bg-white/20"
              }`}
            >
              {showHeatmap ? "Heatmap: ON" : "Control Heatmap"}
            </button>
            <Link
              href={`/play?mode=bot&fen=${encodeURIComponent(fen)}`}
              className="rounded-lg bg-emerald-400/20 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-400/30"
            >
              Play From Here vs Bot →
            </Link>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setFen(p.fen);
                  setFenInput(p.fen);
                  setRecord(null);
                }}
                className="rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:bg-white/20"
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex gap-2">
            <input
              value={fenInput}
              onChange={(e) => setFenInput(e.target.value)}
              className="flex-1 rounded-xl border border-white/15 bg-slate-950 px-3 py-1.5 font-mono text-[11px] text-slate-200"
            />
            <button
              type="button"
              onClick={() => {
                try {
                  const loaded = new Chess(fenInput.trim()).fen();
                  setFen(loaded);
                  setFenInput(loaded);
                  setRecord(null);
                  setError(null);
                } catch {
                  setError("Invalid FEN");
                }
              }}
              className="rounded-xl bg-white/10 px-3 py-1.5 text-xs font-bold text-white"
            >
              Load
            </button>
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/5 p-4 space-y-3">
            <div className="text-xs font-black uppercase tracking-wider text-slate-400">
              Select Debate Panel
            </div>
            <div className="flex flex-wrap gap-1.5">
              {DEBATE_MODELS.map((m) => {
                const active = selectedModels.includes(m.id);
                const available = isAvailable(m.id, health);
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={!available}
                    title={health?.[m.id]?.reason}
                    onClick={() => toggleModel(m.id)}
                    className={`disabled:cursor-not-allowed disabled:opacity-50 rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                      active ? "bg-cyan-400 text-slate-950" : "bg-white/10 text-slate-300"
                    }`}
                  >
                    {m.label}
                    {!available && " (not set up)"}
                  </button>
                );
              })}
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={running}
                onClick={startDebate}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-amber-400 py-2.5 text-xs font-black text-slate-950 hover:bg-amber-300 disabled:opacity-50"
              >
                {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                {running ? "Running 3-Round Debate..." : "Run AI Debate"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setFen(START_FEN);
                  setFenInput(START_FEN);
                  setRecord(null);
                }}
                className="rounded-xl bg-white/10 px-3 py-2 text-xs font-bold text-slate-200"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
              {error}
            </div>
          )}
        </div>

        {/* Right: Debate Rounds & Disagreement Analysis */}
        <div className="lg:col-span-7 space-y-4">
          {!record ? (
            <div className="rounded-3xl border border-dashed border-white/10 bg-slate-900/40 p-10 text-center text-xs text-slate-400">
              Select AI models and click <b>Run AI Debate</b> to compare blind Round 1 proposals, Round 2 re-evaluations, and final Stockfish verification.
            </div>
          ) : (
            <>
              {/* Final Verification Banner */}
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-black text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" />
                    Final Engine Verification ({record.finalSummary.verifiedBy})
                  </div>
                  <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-bold text-white">
                    {record.consensusReached
                      ? "Round 2 Consensus Reached"
                      : `${record.disagreementCount} Distinct Round 1 Proposals`}
                  </span>
                </div>
                <div className="mt-2 text-slate-200">
                  Verified Best: <b className="text-white">{record.finalSummary.bestMoveSan ?? "—"}</b>{" "}
                  ({record.finalSummary.mate !== null
                    ? `mate in ${Math.abs(record.finalSummary.mate)}`
                    : `cp: ${record.finalSummary.cp ?? "—"}`}, depth: {record.finalSummary.depth ?? "—"})
                  {record.finalSummary.pvSan.length > 0 && (
                    <span className="ml-2 font-mono text-slate-400">
                      PV: {record.finalSummary.pvSan.slice(0, 5).join(" ")}
                    </span>
                  )}
                </div>
              </div>

              {/* Participant Round 1 -> Round 2 Cards */}
              <div className="space-y-2.5">
                {record.participants.map((p) => (
                  <div
                    key={p.modelId}
                    className="rounded-2xl border border-white/10 bg-slate-950/70 p-4 text-xs space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-black text-white">{p.modelName}</span>
                        <span className="ml-2 rounded bg-white/10 px-2 py-0.5 text-[10px] text-slate-300">
                          {p.category}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 font-mono font-black">
                        <span className="rounded bg-white/10 px-2 py-0.5 text-cyan-300">
                          R1: {p.round1MoveSan}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5 text-slate-500" />
                        <span
                          className={`rounded px-2 py-0.5 ${
                            p.changedMind
                              ? "bg-amber-400/20 text-amber-300"
                              : "bg-emerald-500/20 text-emerald-300"
                          }`}
                        >
                          R2: {p.round2MoveSan} {p.changedMind ? "(Switched)" : "(Held)"}
                        </span>
                      </div>
                    </div>

                    <div className="text-slate-400">
                      <b>Round 1 (Blind):</b> {p.round1Reasoning}
                    </div>
                    <div className="text-slate-300">
                      <b>Round 2 (Re-eval):</b> {p.round2Reasoning}
                    </div>

                    {/* Strictly separated metric badges */}
                    <div className="flex flex-wrap gap-2 pt-1 text-[11px]">
                      {p.engineEval && (
                        <span className="rounded-lg bg-amber-400/10 px-2.5 py-1 text-amber-300">
                          Engine Eval:{" "}
                          {p.engineEval.mate !== null ? `M${p.engineEval.mate}` : `${p.engineEval.cp ?? "—"} cp`} (d{p.engineEval.depth ?? "?"})
                        </span>
                      )}
                      {p.humanPrediction && (
                        <span className="rounded-lg bg-teal-500/15 px-2.5 py-1 text-teal-300">
                          Human Move Pred: {p.humanPrediction.predictedSan}
                          {p.humanPrediction.probability !== null
                            ? ` (${Math.round(p.humanPrediction.probability * 100)}%)`
                            : ""}
                        </span>
                      )}
                      {p.decisionConfidence && (
                        <span className="rounded-lg bg-purple-500/15 px-2.5 py-1 text-purple-300">
                          Decision Confidence:{" "}
                          {p.decisionConfidence.preferenceScore !== null
                            ? `${Math.round(p.decisionConfidence.preferenceScore * 100)}%`
                            : `${p.decisionConfidence.latencyMs}ms`}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Candidate Disagreement Matrix */}
              <div className="rounded-2xl border border-white/10 bg-white/5 p-4 text-xs space-y-2">
                <div className="font-black uppercase tracking-wider text-slate-400">
                  Candidate Move Matrix
                </div>
                {record.finalSummary.candidateRankings.map((c) => (
                  <div
                    key={c.uci}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-950/60 px-3 py-2"
                  >
                    <span className="font-mono font-black text-white">{c.san}</span>
                    <span className="text-slate-400">
                      R1: {c.supportersRound1.join(", ") || "—"} | R2: {c.supportersRound2.join(", ") || "—"}
                    </span>
                    <span className="font-mono text-amber-300">
                      {c.cp !== null ? `${c.cp} cp` : c.mate !== null ? `M${c.mate}` : "—"}
                    </span>
                  </div>
                ))}
              </div>

              {record.skippedModels.length > 0 && (
                <div className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-3 text-xs space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Gracefully Skipped Unavailable Models
                  </div>
                  {record.skippedModels.map((s) => (
                    <div key={s.modelId} className="text-slate-400">
                      • {s.modelId}: {s.reason}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {history.length > 0 && (
            <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-4 text-xs space-y-2">
              <div className="font-black uppercase tracking-wider text-slate-400">
                Recent Reproducible Debates
              </div>
              <div className="flex flex-wrap gap-1.5">
                {history.slice(0, 6).map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => {
                      setRecord(h);
                      setFen(h.fen);
                      setFenInput(h.fen);
                    }}
                    className="rounded-lg bg-white/10 px-2.5 py-1 font-mono text-[11px] text-slate-200 hover:bg-white/20"
                  >
                    {h.finalSummary.bestMoveSan ?? "?"} ({h.participants.length} AIs)
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
