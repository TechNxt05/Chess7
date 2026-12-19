"use client";

import React, { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { API_BASE } from "@/lib/api";

export function BackendStatusBanner() {
  const [status, setStatus] = useState<"CHECKING" | "WAKING" | "CONNECTED">("CHECKING");

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;

    // Only show the banner if the first health check takes > 600ms (cold start / Render wake-up)
    const showDelay = setTimeout(() => {
      if (active) {
        setStatus((prev) => (prev === "CHECKING" ? "WAKING" : prev));
      }
    }, 600);

    const ping = async () => {
      try {
        const controller = new AbortController();
        const abortTimer = setTimeout(() => controller.abort(), 8000);
        const res = await fetch(`${API_BASE}/api/health`, {
          cache: "no-store",
          signal: controller.signal,
        });
        clearTimeout(abortTimer);
        if (res.ok) {
          if (active) setStatus("CONNECTED");
          return;
        }
      } catch {
        // Backend still waking up or unreachable
      }

      if (active) {
        setStatus("WAKING");
        timer = setTimeout(ping, 3000);
      }
    };

    void ping();

    return () => {
      active = false;
      clearTimeout(showDelay);
      if (timer) clearTimeout(timer);
    };
  }, []);

  if (status !== "WAKING") return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center justify-center gap-2 border-b border-amber-400/30 bg-amber-500/15 px-4 py-2 text-xs font-bold text-amber-200"
    >
      <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-300" />
      <span>Connecting to the backend server...</span>
    </div>
  );
}
