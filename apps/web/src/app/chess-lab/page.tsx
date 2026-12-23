"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  Bot,
  CheckCircle2,
  Cpu,
  FlaskConical,
  GitCompare,
  Lock,
  Settings,
  ShieldAlert,
  Swords,
} from "lucide-react";
import type { LabModelDefinition, LabModelHealth } from "@chess7/shared-types";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/AuthContext";

interface ModelWithHealth extends LabModelDefinition {
  health?: LabModelHealth;
}

interface ModelsResponse {
  hardwareProfile: "cpu" | "gpu";
  isLabAdmin: boolean;
  models: ModelWithHealth[];
}

function StatusBadge({ health }: { health?: LabModelHealth }) {
  const status = health?.status ?? "UNAVAILABLE";
  if (status === "ACTIVE") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-black text-emerald-300">
        <CheckCircle2 className="h-3 w-3" /> ACTIVE
      </span>
    );
  }
  if (status === "DEACTIVATED") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-black text-amber-300">
        <Lock className="h-3 w-3" /> DEACTIVATED
      </span>
    );
  }
  if (status === "ADMIN_ONLY") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-purple-500/20 px-2 py-0.5 text-[10px] font-black text-purple-300">
        <Lock className="h-3 w-3" /> ADMIN ONLY
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-slate-500/20 px-2 py-0.5 text-[10px] font-black text-slate-300">
      <ShieldAlert className="h-3 w-3" /> UNAVAILABLE
    </span>
  );
}

export default function ChessLabOverviewPage() {
  const { user } = useAuth();
  const [data, setData] = useState<ModelsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch<ModelsResponse>("/api/lab/models")
      .then((res) => {
        if (!active) return;
        setData(res);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load Chess Lab registry");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user?.id]);

  const activeCount = data?.models.filter((m) => m.health?.available).length ?? 0;

  return (
    <div className="space-y-6">
      {/* Quick-Start & Environment Summary */}
      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
          <div className="flex items-center justify-between text-xs font-bold text-slate-400">
            <span>Active AI Systems</span>
            <Activity className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-black text-white">
            {loading ? "…" : `${activeCount} / ${data?.models.length ?? 0}`}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Browser Stockfish 19 WASM &amp; Lichess Cloud run at zero server cost.
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
          <div className="flex items-center justify-between text-xs font-bold text-slate-400">
            <span>Hardware Profile</span>
            <Cpu className="h-4 w-4 text-cyan-400" />
          </div>
          <div className="mt-2 text-2xl font-black uppercase text-white">
            {loading ? "…" : data?.hardwareProfile ?? "CPU"}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Supports free browser mode, Hostinger CPU VPS, or AWS GPU worker scaling.
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
          <div className="flex items-center justify-between text-xs font-bold text-slate-400">
            <span>Lab Configuration</span>
            <Settings className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <Link
              href="/chess-lab/settings"
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-400 px-3 py-1.5 text-xs font-black text-slate-950 hover:bg-cyan-300"
            >
              Inspect Providers &amp; Health <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <p className="mt-2 text-xs text-slate-400">
            Check API keys, worker status, and model capabilities.
          </p>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="grid gap-3 sm:grid-cols-3">
        <Link
          href="/chess-lab/compare"
          className="group rounded-2xl border border-white/10 bg-white/5 p-4 transition hover:border-cyan-400/40 hover:bg-white/10"
        >
          <div className="flex items-center gap-2 text-sm font-black text-white">
            <GitCompare className="h-4 w-4 text-cyan-400" />
            Multi-Model Comparison
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Compare recommendations, preferences, and evaluations on any position.
          </p>
        </Link>
        <Link
          href="/chess-lab/play"
          className="group rounded-2xl border border-white/10 bg-white/5 p-4 transition hover:border-cyan-400/40 hover:bg-white/10"
        >
          <div className="flex items-center gap-2 text-sm font-black text-white">
            <Bot className="h-4 w-4 text-amber-400" />
            Play Against AI
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Challenge active search engines, neural networks, or decision models.
          </p>
        </Link>
        <Link
          href="/chess-lab/battles"
          className="group rounded-2xl border border-white/10 bg-white/5 p-4 transition hover:border-cyan-400/40 hover:bg-white/10"
        >
          <div className="flex items-center gap-2 text-sm font-black text-white">
            <Swords className="h-4 w-4 text-rose-400" />
            AI-vs-AI Battles
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Pit different AI architectures against each other with live PGN &amp; clock tracking.
          </p>
        </Link>
      </div>

      {/* Model Registry */}
      <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-1">
          <div className="flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-cyan-400" />
            <h2 className="text-sm font-black text-white">Registered AI Competitor &amp; Provider Registry</h2>
          </div>
          <span className="text-[11px] text-slate-400">Live server-verified status</span>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
            {error} — Ensure `@chess7/api` is running to inspect live model health.
          </div>
        )}

        {loading ? (
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-28 animate-pulse rounded-xl bg-white/5" />
            ))}
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {data?.models.map((model) => (
              <div
                key={model.id}
                className="flex flex-col justify-between rounded-xl border border-white/10 bg-white/5 p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-black text-white">{model.name}</div>
                      <div className="mt-0.5 text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                        {model.category.replace("_", " ")} • {model.isFreeTier ? "FREE TIER" : "PAID / WORKER"}
                      </div>
                    </div>
                    <StatusBadge health={model.health} />
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-300">{model.description}</p>
                </div>

                {model.health?.reason && (
                  <div className="mt-3 rounded-lg border border-white/10 bg-slate-950/60 px-2.5 py-1.5 text-[11px] text-slate-400">
                    {model.health.reason}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
