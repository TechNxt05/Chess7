"use client";

import React, { useState } from "react";
import { Chess } from "chess.js";
import { evaluateHybridDecision, type HybridDecisionOutput } from "@chess7/ai-orchestrator";
import type { LabModelAnalysisResult, LabModelId } from "@chess7/shared-types";
import { Layers, Loader2, Play } from "lucide-react";
import { Chess7Board } from "@/components/Chess7Board";
import { apiFetch } from "@/lib/api";
import { runBrowserStockfishLab } from "@/lib/labClientAnalysis";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export default function ChessLabHybridPage() {
  const [fen, setFen] = useState(START_FEN);
  const [primaryModel, setPrimaryModel] = useState<LabModelId>("laya");
  const [verifierModel, setVerifierModel] = useState<LabModelId>("stockfish-wasm");
  const [thresholdCp, setThresholdCp] = useState(80);
  const [running, setRunning] = useState(false);
  const [output, setOutput] = useState<HybridDecisionOutput | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runHybrid = async () => {
    try {
      new Chess(fen);
    } catch {
      setError("Invalid FEN");
      return;
    }
    setRunning(true);
    setError(null);

    try {
      const fetchOne = async (id: LabModelId): Promise<LabModelAnalysisResult> => {
        if (id === "stockfish-wasm") {
          return runBrowserStockfishLab({ fen, movetimeMs: 600, multiPv: 4 });
        }
        const res = await apiFetch<{ results: LabModelAnalysisResult[] }>("/api/lab/analyze", {
          method: "POST",
          body: JSON.stringify({ fen, modelIds: [id], movetimeMs: 600, multiPv: 4 }),
        });
        return res.results[0];
      };

      const [primary, verifier] = await Promise.all([
        fetchOne(primaryModel),
        fetchOne(verifierModel),
      ]);

      const decision = evaluateHybridDecision(
        {
          id: `${primaryModel}-${verifierModel}-shield`,
          name: "Blunder-Shielded Hybrid",
          description: "Primary decision model guarded by verifier threshold",
          primaryModel,
          verifierModel,
          blunderThresholdCp: thresholdCp,
        },
        primary,
        verifier
      );
      setOutput(decision);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Hybrid experiment failed");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="lg:col-span-5">
        <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-4">
          <Chess7Board
            fen={fen}
            movableColor="none"
            premovable={false}
            arrows={
              output?.selectedMoveUci && output.selectedMoveUci.length >= 4
                ? [
                    {
                      orig: output.selectedMoveUci.slice(0, 2),
                      dest: output.selectedMoveUci.slice(2, 4),
                      brush: "green",
                    },
                  ]
                : []
            }
          />
        </div>
      </div>

      <div className="space-y-4 lg:col-span-7">
        <div className="space-y-4 rounded-2xl border border-white/10 bg-slate-950/70 p-5">
          <div className="flex items-center gap-2 text-sm font-black text-white">
            <Layers className="h-4 w-4 text-cyan-400" />
            Hybrid AI Studio (Blunder-Shielded Orchestrator)
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-400">Position FEN</label>
            <input
              value={fen}
              onChange={(e) => setFen(e.target.value)}
              className="mt-1 w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-bold text-slate-400">Primary Model</label>
              <select
                value={primaryModel}
                onChange={(e) => setPrimaryModel(e.target.value as LabModelId)}
                className="mt-1 w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white"
              >
                <option value="laya">Laya (System-1)</option>
                <option value="jev">Jev (System-1)</option>
                <option value="maia">Maia (Human NN)</option>
                <option value="lc0">Lc0 (Neural)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-400">Verifier Engine</label>
              <select
                value={verifierModel}
                onChange={(e) => setVerifierModel(e.target.value as LabModelId)}
                className="mt-1 w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white"
              >
                <option value="stockfish-wasm">Stockfish 19 (WASM)</option>
                <option value="stockfish-native">Stockfish 19 (Worker)</option>
                <option value="berserk">Berserk (Worker)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-400">
                Veto Threshold ({thresholdCp} cp)
              </label>
              <input
                type="range"
                min={20}
                max={300}
                step={10}
                value={thresholdCp}
                onChange={(e) => setThresholdCp(Number(e.target.value))}
                className="mt-3 w-full"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={running}
            onClick={runHybrid}
            className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-400 px-4 py-2 text-xs font-black text-slate-950 hover:bg-cyan-300 disabled:opacity-60"
          >
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            Run Hybrid Experiment
          </button>

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
              {error}
            </div>
          )}
        </div>

        {output && (
          <div className="space-y-3 rounded-2xl border border-white/10 bg-white/5 p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-slate-400">
                Final Hybrid Decision
              </span>
              <span className="rounded-xl bg-emerald-400/20 px-3 py-1 font-mono text-sm font-black text-emerald-200">
                {output.selectedMoveSan ?? output.selectedMoveUci ?? "—"}
              </span>
            </div>
            <p className="text-xs text-slate-200">{output.rationale}</p>
            <div className="flex flex-wrap gap-4 text-[11px] text-slate-400">
              <span>Source: {output.sourceModel}</span>
              <span>Total Latency: {output.totalLatencyMs} ms</span>
              {output.vetoedMoveUci && <span>Vetoed: {output.vetoedMoveUci}</span>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
