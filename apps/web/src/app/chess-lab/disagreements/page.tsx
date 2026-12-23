"use client";

import React, { useEffect, useState } from "react";
import type { LabModelAnalysisResult } from "@chess7/shared-types";
import { Activity, AlertTriangle } from "lucide-react";
import { Chess7Board } from "@/components/Chess7Board";
import { apiFetch } from "@/lib/api";

interface DisagreementRow {
  id: string;
  fen: string;
  category: string;
  maxEvalDeltaCp: number | null;
  modelsJson: LabModelAnalysisResult[];
  createdAt: string;
}

export default function ChessLabDisagreementsPage() {
  const [rows, setRows] = useState<DisagreementRow[]>([]);
  const [selected, setSelected] = useState<DisagreementRow | null>(null);
  const [minDeltaCp, setMinDeltaCp] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<{ disagreements: DisagreementRow[] }>("/api/lab/disagreements")
      .then((res) => {
        const list = res.disagreements ?? [];
        setRows(list);
        if (list.length > 0) setSelected(list[0]);
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, []);

  const filtered = rows.filter((r) => (r.maxEvalDeltaCp ?? 0) >= minDeltaCp);

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-5">
        <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-black text-white">
              <Activity className="h-4 w-4 text-amber-400" />
              Disagreement Explorer
            </div>
            <select
              value={minDeltaCp}
              onChange={(e) => setMinDeltaCp(Number(e.target.value))}
              className="rounded-lg border border-white/15 bg-slate-900 px-2 py-1 text-[11px] text-white"
            >
              <option value={0}>All Disagreements</option>
              <option value={30}>Eval Delta ≥ 30 cp</option>
              <option value={100}>Eval Delta ≥ 100 cp</option>
            </select>
          </div>

          {loading ? (
            <div className="h-32 animate-pulse rounded-xl bg-white/5" />
          ) : filtered.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 p-6 text-center text-xs text-slate-400">
              No disagreements recorded yet. Run multi-model comparisons in <strong>Compare</strong> to capture divergent positions automatically.
            </div>
          ) : (
            <div className="max-h-[420px] space-y-2 overflow-y-auto">
              {filtered.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelected(item)}
                  className={`w-full rounded-xl border p-3 text-left transition ${
                    selected?.id === item.id
                      ? "border-cyan-400/50 bg-cyan-400/10"
                      : "border-white/10 bg-white/5 hover:bg-white/10"
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-bold text-white">
                    <span className="inline-flex items-center gap-1 text-amber-300">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      {item.modelsJson.filter((m) => m.status === "OK").length} Models
                    </span>
                    {item.maxEvalDeltaCp !== null && (
                      <span className="font-mono text-[11px] text-cyan-300">
                        Δ {item.maxEvalDeltaCp} cp
                      </span>
                    )}
                  </div>
                  <div className="mt-1 truncate font-mono text-[10px] text-slate-400">
                    {item.fen}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="space-y-4 lg:col-span-7">
        {selected ? (
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-4">
              <Chess7Board fen={selected.fen} movableColor="none" premovable={false} />
            </div>
            <div className="space-y-2 rounded-2xl border border-white/10 bg-slate-950/70 p-4">
              <div className="text-xs font-black uppercase tracking-wider text-slate-400">
                Conflicting Recommendations
              </div>
              {selected.modelsJson
                .filter((m) => m.status === "OK")
                .map((m) => (
                  <div
                    key={m.modelId}
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs"
                  >
                    <div>
                      <div className="font-bold text-white">{m.modelName}</div>
                      <div className="text-[10px] text-slate-400">
                        {m.mate !== null
                          ? `Mate in ${Math.abs(m.mate)}`
                          : m.cp !== null
                            ? `${m.cp >= 0 ? "+" : ""}${(m.cp / 100).toFixed(2)} pawns`
                            : "Preference model"}
                      </div>
                    </div>
                    <span className="rounded-lg bg-cyan-400/20 px-2.5 py-1 font-mono font-black text-cyan-200">
                      {m.selectedMoveSan ?? m.selectedMoveUci}
                    </span>
                  </div>
                ))}
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-white/15 p-10 text-center text-xs text-slate-400">
            Select a disagreement from the list to inspect the position and divergent continuations.
          </div>
        )}
      </div>
    </div>
  );
}
