"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Cpu, KeyRound, Lock, RefreshCw, Server } from "lucide-react";
import type { LabProviderStatus } from "@chess7/shared-types";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/AuthContext";

interface ProvidersResponse {
  hardwareProfile: "cpu" | "gpu";
  isLabAdmin: boolean;
  providers: LabProviderStatus[];
}

export default function ChessLabSettingsPage() {
  const { user } = useAuth();
  const [data, setData] = useState<ProvidersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = () => {
    setLoading(true);
    apiFetch<ProvidersResponse>("/api/lab/providers/status")
      .then((res) => {
        setData(res);
        setError(null);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Failed to load provider status");
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadStatus();
  }, [user?.id]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/5 p-5">
        <div>
          <h2 className="text-base font-black text-white">AI Configuration &amp; Provider Health</h2>
          <p className="mt-1 text-xs text-slate-400">
            API keys are stored exclusively in server environment variables (`.env` / Render) and never exposed to the browser.
          </p>
        </div>
        <button
          type="button"
          onClick={loadStatus}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-white/10"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh Status
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-4">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-cyan-300">
            <Cpu className="h-4 w-4" /> Compute Profile
          </div>
          <div className="mt-2 text-lg font-black uppercase text-white">
            {data?.hardwareProfile ?? "cpu"}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Controlled by <code className="text-slate-200">ENGINE_HARDWARE_PROFILE=cpu|gpu</code> on the API/Worker server.
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-4">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-300">
            <Server className="h-4 w-4" /> Admin Worker Access
          </div>
          <div className="mt-2 text-lg font-black text-white">
            {data?.isLabAdmin ? "Authorized Admin" : "Standard Public Mode"}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Controlled by <code className="text-slate-200">LAB_ADMIN_USERNAMES</code> when gating local/VPS worker engines.
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-5">
        <div className="mb-4 flex items-center gap-2 text-sm font-black text-white">
          <KeyRound className="h-4 w-4 text-cyan-400" />
          External AI Providers &amp; Worker Connections
        </div>

        <div className="space-y-3">
          {data?.providers.map((p) => (
            <div
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/5 px-4 py-3"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-white">{p.name}</span>
                  <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-slate-300">
                    {p.isFreeTier ? "FREE TIER" : "PAID / SELF-HOSTED"}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-400">{p.detail}</p>
              </div>
              {p.active ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-1 text-xs font-black text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Active
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-500/20 px-2.5 py-1 text-xs font-bold text-slate-300">
                  <Lock className="h-3.5 w-3.5" /> Not Configured
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
