"use client";

import React, { useEffect, useMemo, useState } from "react";
import type { LabModelAnalysisResult } from "@chess7/shared-types";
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
import { runBrowserStockfishLab } from "@/lib/labClientAnalysis";
import { predictNextMoves, type MovePredictionResult } from "@/lib/movePredictor";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export default function ChessLabExplorerPage() {
  const [pgn, setPgn] = useState("");
  const [fen, setFen] = useState(START_FEN);
  const [provider, setProvider] = useState<"gemini" | "groq" | "openrouter">("groq");
  const [question, setQuestion] = useState("What are the key strategic plans in this position?");
  const [coachAnswer, setCoachAnswer] = useState<string | null>(null);
  const [coachError, setCoachError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [fenInput, setFenInput] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [engine, setEngine] = useState<LabModelAnalysisResult | null>(null);
  const [popular, setPopular] = useState<MovePredictionResult | null>(null);

  useEffect(() => {
    let active = true;
    setEngine(null);
    setPopular(null);
    const timer = setTimeout(() => {
      void runBrowserStockfishLab({ fen, movetimeMs: 700, multiPv: 3 }).then((res) => active && setEngine(res));
      void predictNextMoves(fen, { tier: "GM_2500" }).then((res) => active && setPopular(res));
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [fen]);

  /** Accepts a FEN or a PGN. */
  const loadPosition = () => {
    const text = fenInput.trim();
    const c = new Chess();
    try {
      try {
        c.load(text);
      } catch {
        c.loadPgn(text);
        if (c.history().length === 0) throw new Error("empty");
      }
      setPgn(c.pgn());
      setFen(c.fen());
      setCoachAnswer(null);
      setLoadError(null);
    } catch {
      setLoadError("This is not a valid FEN or PGN.");
    }
  };

  const evalText = (c: { cp?: number | null; mate?: number | null }) =>
    c.mate != null ? `M${c.mate}` : c.cp != null ? `${c.cp >= 0 ? "+" : ""}${(c.cp / 100).toFixed(2)}` : "—";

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
      const res = await apiFetch<{ ok: boolean; provider: string; answer: string; error?: string }>("/api/lab/coach", {
        method: "POST",
        body: JSON.stringify({
          fen,
          provider,
          question,
          engineEvalSummary: `Opening: ${opening?.name ?? "Custom"}, Phase: ${phase}${endgame ? `, Endgame: ${endgame}` : ""}${engine?.candidates[0] ? `, Stockfish: ${engine.candidates.map((c) => `${c.san} (${evalText(c)})`).join(", ")}` : ""}`,
        }),
      });
      if (!res.ok) {
        setCoachError(res.error || "Coach unavailable");
      } else {
        setCoachAnswer(res.provider === provider ? res.answer : `${res.answer}\n\n(Answered by ${res.provider}: ${provider} is unavailable right now.)`);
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
          <div className="mt-3 flex gap-2">
            <input
              value={fenInput}
              onChange={(e) => setFenInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && loadPosition()}
              placeholder="Paste a FEN or PGN..."
              className="min-w-0 flex-1 rounded-xl border border-white/15 bg-slate-900 px-3 py-1.5 text-xs text-white"
            />
            <button
              type="button"
              onClick={loadPosition}
              disabled={!fenInput.trim()}
              className="rounded-xl bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/20 disabled:opacity-50"
            >
              Load
            </button>
          </div>
          {loadError && <div className="mt-2 text-xs text-rose-300">{loadError}</div>}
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

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-white/10 bg-white/5 p-3 text-xs">
            <div className="text-[10px] font-bold uppercase text-slate-400">Stockfish 19 top moves</div>
            <div className="mt-2 space-y-1">
              {engine === null ? (
                <span className="text-slate-400">Analyzing...</span>
              ) : engine.candidates.length === 0 ? (
                <span className="text-slate-400">{engine.error ?? "The game is over."}</span>
              ) : (
                engine.candidates.map((c) => (
                  <div key={c.uci} className="flex gap-2">
                    <b className="w-12 text-amber-300">{c.san}</b>
                    <span className="w-12 font-mono text-white">{evalText(c)}</span>
                    <span className="truncate font-mono text-slate-400">{c.pvSan?.slice(1, 6).join(" ")}</span>
                  </div>
                ))
              )}
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 p-3 text-xs">
            <div className="text-[10px] font-bold uppercase text-slate-400">
              Likely next moves{popular ? ` • ${popular.sourceLabel}` : ""}
            </div>
            <div className="mt-2 space-y-1">
              {popular === null ? (
                <span className="text-slate-400">Loading...</span>
              ) : popular.predictions.length === 0 ? (
                <span className="text-slate-400">No moves to show.</span>
              ) : (
                popular.predictions.map((m) => (
                  <div key={m.uci} className="flex justify-between">
                    <b className="text-amber-300">{m.san}</b>
                    <span className="font-mono text-white">{m.probability.toFixed(1)}%</span>
                  </div>
                ))
              )}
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
