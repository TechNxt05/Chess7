"use client";

import React, { useMemo, useState } from "react";
import { Chess } from "chess.js";
import {
  computeGamePhase,
  detectChessEndgame,
  detectChessOpening,
  getLegalDestsMap,
} from "@chess7/chess-engine";
import { Loader2, MessageSquare, Microscope, RotateCcw } from "lucide-react";
import { Chess7Board } from "@/components/Chess7Board";
import { apiFetch } from "@/lib/api";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export default function ChessLabExplorerPage() {
  const [pgn, setPgn] = useState("");
  const [fen, setFen] = useState(START_FEN);
  const [provider, setProvider] = useState<"gemini" | "groq" | "openrouter">("gemini");
  const [question, setQuestion] = useState("What are the key strategic plans in this position?");
  const [coachAnswer, setCoachAnswer] = useState<string | null>(null);
  const [coachError, setCoachError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);

  const chess = useMemo(() => {
    const c = new Chess();
    if (pgn) {
      try {
        c.loadPgn(pgn);
      } catch {
        // fallback
      }
    }
    return c;
  }, [pgn]);

  const opening = useMemo(() => detectChessOpening(chess.history({ verbose: true })), [chess]);
  const endgame = useMemo(() => detectChessEndgame(fen), [fen]);
  const phase = useMemo(() => computeGamePhase(fen, chess.history().length), [fen, chess]);
  const dests = useMemo(() => getLegalDestsMap("standard", fen), [fen]);

  const onMove = (from: string, to: string, promotion?: "q" | "r" | "b" | "n") => {
    const next = new Chess();
    if (pgn) next.loadPgn(pgn);
    try {
      const m = next.move({ from, to, promotion: promotion ?? "q" });
      if (!m) return;
      setPgn(next.pgn());
      setFen(next.fen());
      setCoachAnswer(null);
    } catch {
      // ignore
    }
  };

  const askCoach = async () => {
    setAsking(true);
    setCoachError(null);
    try {
      const res = await apiFetch<{ ok: boolean; answer: string; error?: string }>("/api/lab/coach", {
        method: "POST",
        body: JSON.stringify({
          fen,
          provider,
          question,
          engineEvalSummary: `Opening: ${opening?.name ?? "Custom"}, Phase: ${phase}${endgame ? `, Endgame: ${endgame}` : ""}`,
        }),
      });
      if (!res.ok) {
        setCoachError(res.error || "Coach unavailable");
      } else {
        setCoachAnswer(res.answer);
      }
    } catch (err) {
      setCoachError(err instanceof Error ? err.message : "Failed to reach coach");
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-6">
        <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-black text-white">
              <Microscope className="h-4 w-4 text-cyan-400" />
              Position Explorer
            </div>
            <button
              type="button"
              onClick={() => {
                setPgn("");
                setFen(START_FEN);
                setCoachAnswer(null);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-bold text-slate-300 hover:bg-white/10"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </button>
          </div>
          <Chess7Board
            fen={fen}
            turnColor={chess.turn() === "w" ? "white" : "black"}
            movableColor={chess.turn() === "w" ? "white" : "black"}
            dests={dests}
            onMove={onMove}
            premovable={false}
          />
        </div>
      </div>

      <div className="space-y-4 lg:col-span-6">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-white/10 bg-white/5 p-3">
            <div className="text-[10px] font-bold uppercase text-slate-400">Phase</div>
            <div className="mt-1 text-sm font-black text-white">{phase}</div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 p-3 sm:col-span-2">
            <div className="text-[10px] font-bold uppercase text-slate-400">Opening / Endgame</div>
            <div className="mt-1 text-sm font-black text-amber-300">
              {endgame ?? (opening ? `${opening.eco} ${opening.name}` : "Custom / Middlegame")}
            </div>
          </div>
        </div>

        <div className="space-y-3 rounded-2xl border border-white/10 bg-slate-950/70 p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-black text-white">
              <MessageSquare className="h-4 w-4 text-emerald-400" />
              Grounded AI Chess Coach
            </div>
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value as "gemini" | "groq" | "openrouter")}
              className="rounded-lg border border-white/15 bg-slate-900 px-2.5 py-1 text-xs text-white"
            >
              <option value="gemini">Gemini (Free Tier)</option>
              <option value="groq">Groq (Free Tier)</option>
              <option value="openrouter">OpenRouter (Free Tier)</option>
            </select>
          </div>

          <textarea
            rows={2}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            className="w-full rounded-xl border border-white/15 bg-slate-900 p-2.5 text-xs text-white"
          />

          <button
            type="button"
            disabled={asking}
            onClick={askCoach}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-400 px-4 py-2 text-xs font-black text-slate-950 hover:bg-emerald-300 disabled:opacity-60"
          >
            {asking && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Ask Coach
          </button>

          {coachError && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
              {coachError}
            </div>
          )}

          {coachAnswer && (
            <div className="whitespace-pre-wrap rounded-xl border border-white/10 bg-white/5 p-3 text-xs leading-relaxed text-slate-200">
              {coachAnswer}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
