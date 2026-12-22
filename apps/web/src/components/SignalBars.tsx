"use client";

import React from "react";

interface SignalBarsProps {
  connected: boolean;
  latencyMs?: number | null;
}

export function SignalBars({ connected, latencyMs }: SignalBarsProps) {
  const ms = typeof latencyMs === "number" ? latencyMs : 60;
  const level = !connected ? 0 : ms < 120 ? 4 : ms < 240 ? 3 : ms < 450 ? 2 : 1;
  const activeColor =
    level >= 3
      ? "bg-emerald-400"
      : level === 2
        ? "bg-amber-400"
        : "bg-rose-500";

  const title = connected
    ? `Connected (${ms} ms)`
    : "Connection lost — reconnecting...";

  return (
    <span
      title={title}
      className="inline-flex items-end gap-[2px] rounded-md bg-white/5 px-1.5 py-1"
    >
      {[1, 2, 3, 4].map((bar) => (
        <span
          key={bar}
          style={{ height: `${4 + bar * 3}px` }}
          className={`w-[3px] rounded-xs transition-colors ${
            bar <= level ? activeColor : "bg-slate-600/60"
          }`}
        />
      ))}
    </span>
  );
}
