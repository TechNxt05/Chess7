"use client";

import React, { useEffect, useState } from "react";
import { computePercentile, toCsv } from "@chess7/benchmarking";
import { Cpu, Download, Loader2, Play } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { analyzeWithLabModel, useLabAvailability } from "@/lib/labBattle";
import { LabModelOptions } from "@/components/LabModelOptions";

const BENCHMARK_SUITES: Record<
  string,
  { label: string; positions: Array<{ label: string; fen: string; referenceMoveUci: string }> }
> = {
  OPENING: {
    label: "Opening Suite (3 positions)",
    positions: [
      {
        label: "Starting Position",
        fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
        referenceMoveUci: "e2e4",
      },
      {
        label: "Ruy Lopez",
        fen: "r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 4",
        referenceMoveUci: "b5a4",
      },
      {
        label: "Sicilian Najdorf",
        fen: "rnbqkb1r/1p2pppp/p2p1n2/8/3NP3/2N5/PPP2PPP/R1BQKB1R w KQkq - 0 6",
        referenceMoveUci: "f1e2",
      },
    ],
  },
  TACTICAL: {
    label: "Tactical & Endgame Suite (3 positions)",
    positions: [
      {
        label: "Back Rank / Fork",
        fen: "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1",
        referenceMoveUci: "d1d8",
      },
      {
        label: "Winning the Opposition",
        fen: "1k6/8/K7/1P6/8/8/8/8 w - - 0 1",
        referenceMoveUci: "a6b6",
      },
      {
        label: "Réti Study (only move draws)",
        fen: "7K/8/k1P5/7p/8/8/8/8 w - - 0 1",
        referenceMoveUci: "h8g7",
      },
    ],
  },
};

interface BenchmarkRow {
  modelId: string;
  positionLabel: string;
  fen: string;
  selectedMoveUci: string | null;
  referenceMoveUci: string;
  matchesRef: boolean;
  latencyMs: number;
  status: string;
}

export default function ChessLabBenchmarksPage() {
  const [suiteKey, setSuiteKey] = useState<keyof typeof BENCHMARK_SUITES>("OPENING");
  const [modelId, setModelId] = useState("stockfish-wasm");
  const [movetimeMs, setMovetimeMs] = useState(350);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const health = useLabAvailability();
  const [rows, setRows] = useState<BenchmarkRow[]>([]);
  const [pastRuns, setPastRuns] = useState<
    Array<{ id: string; name: string; mode: string; summaryJson?: Record<string, unknown> }>
  >([]);

  const loadPastRuns = () =>
    apiFetch<{ benchmarks: typeof pastRuns }>("/api/lab/benchmarks")
      .then((res) => setPastRuns(res.benchmarks ?? []))
      .catch(() => undefined);

  useEffect(() => {
    void loadPastRuns();
  }, []);

  const runSuite = async () => {
    const suite = BENCHMARK_SUITES[suiteKey];
    setRunning(true);
    const out: BenchmarkRow[] = [];

    setError(null);
    for (const pos of suite.positions) {
      let res;
      try {
        res = await analyzeWithLabModel(modelId, { fen: pos.fen, movetimeMs, multiPv: 1 });
      } catch (err) {
        setError(err instanceof Error ? err.message : "The benchmark stopped");
        setRunning(false);
        return;
      }
      out.push({
        modelId,
        positionLabel: pos.label,
        fen: pos.fen,
        selectedMoveUci: res.selectedMoveUci,
        referenceMoveUci: pos.referenceMoveUci,
        matchesRef: res.selectedMoveUci === pos.referenceMoveUci,
        latencyMs: res.latencyMs,
        status: res.status,
      });
    }

    setRows(out);
    setRunning(false);

    await apiFetch("/api/lab/benchmarks", {
      method: "POST",
      body: JSON.stringify({
        name: `${suite.label} — ${modelId}`,
        mode: suiteKey,
        modelIds: [modelId],
        clientResults: out.map((r) => ({
          modelId: r.modelId,
          fen: r.fen,
          selectedMoveUci: r.selectedMoveUci,
          referenceMoveUci: r.referenceMoveUci,
          latencyMs: r.latencyMs,
        })),
      }),
    }).catch(() => setError("The benchmark finished, but it could not be saved."));
    await loadPastRuns();
  };

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const latencies = rows.map((r) => r.latencyMs);
  const p50 = computePercentile(latencies, 50);
  const p95 = computePercentile(latencies, 95);
  const agreePct =
    rows.length > 0
      ? Math.round((rows.filter((r) => r.matchesRef).length / rows.length) * 1000) / 10
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-slate-950/70 p-5">
        <div className="flex items-center gap-2 text-sm font-black text-white">
          <Cpu className="h-4 w-4 text-cyan-400" />
          Benchmark Laboratory
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={suiteKey}
            onChange={(e) => setSuiteKey(e.target.value as keyof typeof BENCHMARK_SUITES)}
            className="rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white"
          >
            {Object.entries(BENCHMARK_SUITES).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>

          <select
            value={modelId}
            onChange={(e) => setModelId(e.target.value)}
            className="rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white"
          >
            <LabModelOptions
              ids={["stockfish-wasm", "stockfish-wasm:5", "stockfish-wasm:0", "lichess-cloud", "laya", "jev", "stockfish-native", "lc0", "berserk"]}
              health={health}
            />
          </select>

          <select
            value={movetimeMs}
            onChange={(e) => setMovetimeMs(Number(e.target.value))}
            className="rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white"
          >
            <option value={250}>250 ms</option>
            <option value={350}>350 ms</option>
            <option value={700}>700 ms</option>
          </select>

          <button
            type="button"
            disabled={running}
            onClick={runSuite}
            className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-400 px-4 py-2 text-xs font-black text-slate-950 hover:bg-cyan-300 disabled:opacity-60"
          >
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            Run Benchmark
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</div>
      )}

      {rows.length > 0 && (
        <>
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-white/10 bg-white/5 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-400">Reference Match</div>
              <div className="mt-1 text-xl font-black text-emerald-300">{agreePct}%</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-400">P50 Latency</div>
              <div className="mt-1 text-xl font-black text-white">{p50} ms</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-400">P95 Latency</div>
              <div className="mt-1 text-xl font-black text-white">{p95} ms</div>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 p-3">
              <button
                type="button"
                onClick={() =>
                  downloadFile(
                    toCsv(rows as unknown as Array<Record<string, unknown>>),
                    `chess7-benchmark-${suiteKey.toLowerCase()}.csv`,
                    "text/csv"
                  )
                }
                className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-white/20"
              >
                <Download className="h-3.5 w-3.5" /> CSV
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadFile(
                    JSON.stringify(rows, null, 2),
                    `chess7-benchmark-${suiteKey.toLowerCase()}.json`,
                    "application/json"
                  )
                }
                className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-white/20"
              >
                <Download className="h-3.5 w-3.5" /> JSON
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-white/10 bg-slate-950/70 p-4">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-[11px] uppercase text-slate-400">
                  <th className="py-2 pr-4">Position</th>
                  <th className="py-2 pr-4">Selected</th>
                  <th className="py-2 pr-4">Reference</th>
                  <th className="py-2 pr-4">Latency</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {rows.map((r, i) => (
                  <tr key={i} className="text-slate-200">
                    <td className="py-2.5 pr-4 font-bold text-white">{r.positionLabel}</td>
                    <td className="py-2.5 pr-4 font-mono">{r.selectedMoveUci ?? "—"}</td>
                    <td className="py-2.5 pr-4 font-mono text-slate-400">{r.referenceMoveUci}</td>
                    <td className="py-2.5 pr-4">{r.latencyMs} ms</td>
                    <td className="py-2.5">
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                          r.matchesRef
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-slate-500/20 text-slate-300"
                        }`}
                      >
                        {r.status !== "OK" ? r.status : r.matchesRef ? "MATCH" : "DIFFERENT"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {pastRuns.length > 0 && (
        <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
          <div className="mb-2 text-xs font-black uppercase tracking-wider text-slate-400">
            Saved Benchmark Runs
          </div>
          <div className="space-y-1.5 text-xs">
            {pastRuns.slice(0, 5).map((run) => (
              <div key={run.id} className="flex justify-between rounded-lg bg-slate-950/60 px-3 py-2">
                <span className="font-bold text-white">{run.name}</span>
                <span className="text-slate-400">{run.mode}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
