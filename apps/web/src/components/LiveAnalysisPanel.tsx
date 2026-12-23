"use client";

import React from "react";
import { Brain, Lock, Sparkles } from "lucide-react";
import {
  CLASSIFICATION_META,
  type AnalysisEngineMode,
  type GameAnalysisSummary,
  type PositionEval,
} from "@/lib/chessAnalysis";

export function formatEvalScore(ev?: PositionEval | null): string {
  if (!ev) return "0.0";
  if (ev.mate !== null) return ev.mate > 0 ? `M${ev.mate}` : `-M${Math.abs(ev.mate)}`;
  const pawns = ev.cp / 100;
  return `${pawns >= 0 ? "+" : ""}${pawns.toFixed(1)}`;
}

export function AdvantageBar({
  evalPos,
  orientation = "white",
}: {
  evalPos?: PositionEval | null;
  orientation?: "white" | "black";
}) {
  const whitePct = evalPos?.winPctWhite ?? 50;
  const label = formatEvalScore(evalPos);
  const topIsBlack = orientation === "white";
  const topPct = topIsBlack ? 100 - whitePct : whitePct;

  return (
    <div className="flex flex-col items-center gap-1">
      <div className="relative h-full min-h-[260px] w-6 overflow-hidden rounded-xl border border-white/15 bg-slate-100 shadow-inner sm:min-h-[420px]">
        <div
          className={`w-full transition-all duration-300 ${topIsBlack ? "bg-slate-900" : "bg-slate-100"}`}
          style={{ height: `${Math.max(4, Math.min(96, topPct))}%` }}
        />
        <span className="absolute inset-x-0 top-1.5 text-center text-[9px] font-black text-amber-400 mix-blend-difference">
          {label}
        </span>
      </div>
    </div>
  );
}

export function LiveAnalysisPanel({
  analysis,
  currentPly,
  locked,
  unavailable = false,
  engineMode,
  onEngineModeChange,
  showBestArrow,
  onToggleBestArrow,
}: {
  analysis: GameAnalysisSummary;
  currentPly: number;
  locked: boolean;
  /** The engine does not know this variant's rules. */
  unavailable?: boolean;
  engineMode: AnalysisEngineMode;
  onEngineModeChange: (m: AnalysisEngineMode) => void;
  showBestArrow: boolean;
  onToggleBestArrow: () => void;
}) {
  if (unavailable) {
    return (
      <div className="rounded-2xl border border-white/10 bg-white/5 p-4 text-[11px] text-slate-400">
        Computer analysis supports standard chess and Chess960 only.
      </div>
    );
  }

  if (locked) {
    return (
      <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
        <div className="flex items-center gap-2 text-xs font-black text-slate-300">
          <Lock className="h-4 w-4 text-amber-400" />
          Fair Play Mode — Live Analysis OFF
        </div>
        <p className="mt-1 text-[11px] text-slate-400">
          Engine advantage bar, best move, and accuracy are hidden during this match and will unlock automatically when the game ends.
        </p>
      </div>
    );
  }

  const curEval = analysis.evalsByPly[currentPly] ?? analysis.evalsByPly[0];
  const lastMove = currentPly > 0 ? analysis.analyzedMoves[currentPly] : undefined;
  const plies = Object.keys(analysis.evalsByPly)
    .map(Number)
    .sort((a, b) => a - b);

  const graphPoints =
    plies.length > 1
      ? plies
          .map((p, idx) => {
            const x = (idx / Math.max(1, plies.length - 1)) * 280;
            const y = 56 - ((analysis.evalsByPly[p]?.winPctWhite ?? 50) / 100) * 52;
            return `${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(" ")
      : "0,30 280,30";

  return (
    <div className="space-y-3 rounded-2xl border border-emerald-400/25 bg-slate-950/80 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Brain className="h-4 w-4 text-emerald-400" />
          <span className="text-xs font-black text-white">Live Analysis</span>
          <span className="rounded-md bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
            {formatEvalScore(curEval)}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onEngineModeChange(engineMode === "STOCKFISH" ? "LICHESS" : "STOCKFISH")}
            className="rounded-lg border border-white/15 bg-white/5 px-2 py-1 text-[10px] font-bold text-slate-200 hover:bg-white/10"
          >
            {engineMode === "STOCKFISH" ? "Stockfish 19" : "Lichess Cloud"}
          </button>
          <button
            type="button"
            onClick={onToggleBestArrow}
            className={`rounded-lg px-2 py-1 text-[10px] font-bold ${
              showBestArrow ? "bg-amber-400 text-slate-950" : "border border-white/15 bg-white/5 text-slate-300"
            }`}
          >
            Arrow {showBestArrow ? "ON" : "OFF"}
          </button>
        </div>
      </div>

      {/* Accuracy Row */}
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-2">
          <p className="text-[10px] text-slate-400">White Accuracy</p>
          <p className="text-sm font-black text-white">
            {analysis.whiteAccuracy > 0 ? `${analysis.whiteAccuracy}%` : "—"}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-2">
          <p className="text-[10px] text-slate-400">Black Accuracy</p>
          <p className="text-sm font-black text-white">
            {analysis.blackAccuracy > 0 ? `${analysis.blackAccuracy}%` : "—"}
          </p>
        </div>
      </div>

      {/* Latest Move Classification & Best Move */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs">
        {lastMove ? (
          <div className="flex items-center gap-2">
            <span className="font-bold text-white">{lastMove.san}</span>
            <span
              className={`rounded-md px-1.5 py-0.5 text-[10px] font-black ${
                CLASSIFICATION_META[lastMove.classification].badgeClass
              }`}
            >
              {CLASSIFICATION_META[lastMove.classification].symbol}{" "}
              {CLASSIFICATION_META[lastMove.classification].label}
            </span>
          </div>
        ) : (
          <span className="text-slate-400">Starting position</span>
        )}
        {curEval?.bestMoveSan && (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-300">
            <Sparkles className="h-3 w-3" /> Best: {curEval.bestMoveSan}
          </span>
        )}
      </div>

      {/* Live Eval Graph */}
      <div className="rounded-xl border border-white/10 bg-slate-900/80 p-2">
        <svg viewBox="0 0 280 60" className="h-14 w-full">
          <line x1="0" y1="30" x2="280" y2="30" stroke="rgba(255,255,255,0.15)" strokeDasharray="3 3" />
          <polyline
            fill="none"
            stroke="#34d399"
            strokeWidth="2"
            points={graphPoints}
          />
        </svg>
      </div>
    </div>
  );
}
