"use client";

import React, { useEffect, useState } from "react";
import { AlertCircle, Sparkles } from "lucide-react";
import { competitorLabel } from "@chess7/benchmarking";
import { apiFetch } from "@/lib/api";

interface LeaderboardEntry {
  modelId: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  asWhite: number;
  asBlack: number;
  scorePct: number;
  elo: number;
  ciLower: number;
  ciUpper: number;
  isProvisional: boolean;
}

export default function ChessLabLeaderboardPage() {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<{ leaderboard: LeaderboardEntry[] }>("/api/lab/leaderboard")
      .then((res) => setEntries(res.leaderboard ?? []))
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2.5 rounded-2xl border border-amber-400/25 bg-amber-400/10 p-4 text-xs text-amber-200">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
        <div>
          <strong>Scientific Note:</strong> Elo estimates are computed from recorded Chess Lab battles. Entries with fewer than 15 games are marked <strong>Provisional</strong> with 95% confidence intervals. Do not compare ratings from different time controls or hardware budgets.
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-white/10 bg-slate-950/70 p-5">
        <div className="mb-4 flex items-center gap-2 text-sm font-black text-white">
          <Sparkles className="h-4 w-4 text-cyan-400" />
          AI Performance Leaderboard
        </div>

        {loading ? (
          <div className="h-28 animate-pulse rounded-xl bg-white/5" />
        ) : entries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/15 p-8 text-center text-xs text-slate-400">
            No completed AI battles recorded yet. Run matches in <strong>AI Battles</strong> to populate standings.
          </div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 text-[11px] uppercase text-slate-400">
                <th className="py-2 pr-4">Model</th>
                <th className="py-2 pr-4">Games</th>
                <th className="py-2 pr-4">W / D / L</th>
                <th className="py-2 pr-4">Score %</th>
                <th className="py-2 pr-4">Est. Elo (95% CI)</th>
                <th className="py-2">Color Split (W/B)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {entries.map((e) => (
                <tr key={e.modelId} className="text-slate-200">
                  <td className="py-3 pr-4 font-black text-white">
                    {competitorLabel(e.modelId)}
                    {e.isProvisional && (
                      <span className="ml-2 rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                        PROVISIONAL
                      </span>
                    )}
                  </td>
                  <td className="py-3 pr-4">{e.games}</td>
                  <td className="py-3 pr-4">
                    {e.wins} / {e.draws} / {e.losses}
                  </td>
                  <td className="py-3 pr-4 font-bold text-cyan-300">{e.scorePct}%</td>
                  <td className="py-3 pr-4 font-mono">
                    {e.elo} <span className="text-slate-400">({e.ciLower}–{e.ciUpper})</span>
                  </td>
                  <td className="py-3">
                    {e.asWhite}W / {e.asBlack}B
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
