"use client";

import React, { useState } from "react";
import { Loader2, MessageSquare } from "lucide-react";
import { apiFetch } from "@/lib/api";

export function LabCoachWidget({
  fen,
  evalSummary,
}: {
  fen: string;
  evalSummary?: string;
}) {
  const [provider, setProvider] = useState<"gemini" | "groq" | "openrouter">("groq");
  const [question, setQuestion] = useState("Why is the engine recommending this move?");
  const [answer, setAnswer] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const ask = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ ok: boolean; provider: string; answer: string; error?: string }>("/api/lab/coach", {
        method: "POST",
        body: JSON.stringify({
          fen,
          provider,
          question,
          engineEvalSummary: evalSummary,
        }),
      });
      if (!res.ok) setError(res.error || "Coach unavailable");
      else setAnswer(res.provider === provider ? res.answer : `${res.answer}\n\n(Answered by ${res.provider}: ${provider} is unavailable right now.)`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Coach request failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-2.5 rounded-2xl border border-emerald-400/25 bg-slate-950/70 p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-black text-emerald-300">
          <MessageSquare className="h-3.5 w-3.5" /> Chess Lab AI Coach
        </div>
        <select
          value={provider}
          onChange={(e) => setProvider(e.target.value as "gemini" | "groq" | "openrouter")}
          className="rounded-lg border border-white/15 bg-slate-900 px-2 py-1 text-[11px] text-white"
        >
          <option value="gemini">Gemini</option>
          <option value="groq">Groq</option>
          <option value="openrouter">OpenRouter</option>
        </select>
      </div>
      <div className="flex gap-2">
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          className="flex-1 rounded-xl border border-white/15 bg-slate-900 px-3 py-1.5 text-xs text-white outline-none"
        />
        <button
          type="button"
          disabled={loading}
          onClick={ask}
          className="inline-flex items-center gap-1 rounded-xl bg-emerald-400 px-3 py-1.5 text-xs font-black text-slate-950 hover:bg-emerald-300 disabled:opacity-60"
        >
          {loading && <Loader2 className="h-3 w-3 animate-spin" />}
          Ask
        </button>
      </div>
      {error && <div className="text-[11px] text-amber-300">{error}</div>}
      {answer && (
        <div className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-xl bg-white/5 p-2.5 text-xs text-slate-200">
          {answer}
        </div>
      )}
    </div>
  );
}
