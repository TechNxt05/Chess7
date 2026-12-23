"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  BookmarkPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { Chess7MoveRecord } from "@chess7/chess-engine";
import type { GameAnalysisSummary } from "@/lib/chessAnalysis";
import {
  extractKeyMoments,
  getTrainingMistakes,
  removeTrainingMistake,
  saveTrainingMistake,
  type KeyMoment,
  type KeyMomentCategory,
  type TrainingMistakeItem,
} from "@/lib/keyMomentsCoach";

interface KeyMomentsCoachProps {
  moves: Chess7MoveRecord[];
  analysis: GameAnalysisSummary;
  activeRetryMoment: KeyMoment | null;
  retryFeedback: { correct: boolean; message: string } | null;
  onNavigateToPly: (ply: number) => void;
  onStartRetry: (moment: KeyMoment | null) => void;
  onLoadTrainingItem: (item: TrainingMistakeItem) => void;
  /** Saved mistake being practised on the board, if any. */
  activeTrainingId?: string | null;
}

const CATEGORY_BADGE: Record<KeyMomentCategory, { label: string; cls: string }> = {
  MISSED_WIN: { label: "Missed Win", cls: "bg-rose-500/20 text-rose-300" },
  MISSED_TACTIC: { label: "Missed Tactic", cls: "bg-orange-500/20 text-orange-300" },
  BLUNDER: { label: "Blunder", cls: "bg-red-500/20 text-red-300" },
  MISTAKE: { label: "Mistake", cls: "bg-amber-500/20 text-amber-300" },
  BRILLIANT: { label: "Brilliant", cls: "bg-cyan-500/20 text-cyan-300" },
};

export function KeyMomentsCoach({
  moves,
  analysis,
  activeRetryMoment,
  retryFeedback,
  onNavigateToPly,
  onStartRetry,
  onLoadTrainingItem,
  activeTrainingId = null,
}: KeyMomentsCoachProps) {
  const [view, setView] = useState<"MOMENTS" | "TRAINING">("MOMENTS");
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [trainingItems, setTrainingItems] = useState<TrainingMistakeItem[]>([]);
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setTrainingItems(getTrainingMistakes());
  }, []);

  const moments = useMemo(() => extractKeyMoments(moves, analysis, 6), [moves, analysis]);

  const activeMoment = moments[selectedIdx] ?? null;

  const focusMoment = (index: number) => {
    const m = moments[index];
    if (!m) return;
    setSelectedIdx(index);
    onStartRetry(null);
    onNavigateToPly(Math.max(0, m.ply - 1));
  };

  const handleSave = (m: KeyMoment) => {
    const updated = saveTrainingMistake(m);
    setTrainingItems(updated);
    setSavedIds((prev) => ({ ...prev, [m.id]: true }));
  };

  return (
    <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-extrabold uppercase text-amber-300">
          <GraduationCap className="h-4 w-4" /> Post-Game Key Moments Coach
        </div>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => setView("MOMENTS")}
            className={`rounded-lg px-2.5 py-1 text-[10px] font-black ${
              view === "MOMENTS" ? "bg-amber-400 text-slate-950" : "bg-white/10 text-slate-300"
            }`}
          >
            Key Moments ({moments.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setTrainingItems(getTrainingMistakes());
              setView("TRAINING");
            }}
            className={`rounded-lg px-2.5 py-1 text-[10px] font-black ${
              view === "TRAINING" ? "bg-amber-400 text-slate-950" : "bg-white/10 text-slate-300"
            }`}
          >
            My Training ({trainingItems.length})
          </button>
        </div>
      </div>

      {view === "MOMENTS" ? (
        <>
          {analysis.isAnalyzing && (
            <div className="rounded-xl bg-white/5 px-3 py-2 text-[11px] text-cyan-300">
              Analyzing with Stockfish 19 WASM ({analysis.progress}%)...
            </div>
          )}

          {moves.length === 0 ? (
            <p className="text-[11px] text-slate-400">
              Load a PGN or play moves on the board to unlock the guided Key Moments walkthrough.
            </p>
          ) : moments.length === 0 ? (
            <p className="text-[11px] text-slate-400">
              {analysis.isAnalyzing
                ? "Scanning for turning points, blunders, and missed tactics..."
                : "Clean game! No major blunders or missed tactics detected."}
            </p>
          ) : (
            <div className="space-y-3">
              {/* Walkthrough Stepper */}
              <div className="flex items-center justify-between gap-2 rounded-xl bg-white/5 px-3 py-2">
                <button
                  type="button"
                  disabled={selectedIdx <= 0}
                  onClick={() => focusMoment(Math.max(0, selectedIdx - 1))}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 font-bold text-white disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> Prev
                </button>
                <span className="font-bold text-slate-200">
                  Moment {selectedIdx + 1} / {moments.length}
                </span>
                <button
                  type="button"
                  disabled={selectedIdx >= moments.length - 1}
                  onClick={() => focusMoment(Math.min(moments.length - 1, selectedIdx + 1))}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 font-bold text-white disabled:opacity-40"
                >
                  Next <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Moment Pills */}
              <div className="flex flex-wrap gap-1.5">
                {moments.map((m, i) => {
                  const badge = CATEGORY_BADGE[m.category];
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => focusMoment(i)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-bold transition ${
                        i === selectedIdx
                          ? "bg-amber-400 text-slate-950"
                          : "bg-white/10 text-slate-200 hover:bg-white/20"
                      }`}
                    >
                      <span>
                        {m.moveNumber}
                        {m.color === "w" ? "." : "..."}
                        {m.playedSan}
                      </span>
                      <span
                        className={`rounded px-1 text-[9px] font-black ${
                          i === selectedIdx ? "bg-slate-950/20 text-slate-950" : badge.cls
                        }`}
                      >
                        {badge.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Active Moment Details & Interactive Retry */}
              {activeMoment && (
                <div className="space-y-2.5 rounded-xl bg-slate-950/70 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${CATEGORY_BADGE[activeMoment.category].cls}`}>
                      {CATEGORY_BADGE[activeMoment.category].label} • {activeMoment.evalBeforeLabel} → {activeMoment.evalAfterLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleSave(activeMoment)}
                      className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[10px] font-bold text-slate-200 hover:bg-white/20"
                    >
                      {savedIds[activeMoment.id] ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-400" /> Saved
                        </>
                      ) : (
                        <>
                          <BookmarkPlus className="h-3 w-3" /> Save to Training
                        </>
                      )}
                    </button>
                  </div>

                  {/* The explanation names the best move, so it waits until the player has found it. */}
                  {(activeRetryMoment?.id !== activeMoment.id || retryFeedback?.correct) && (
                    <p className="text-[11px] leading-relaxed text-slate-200">{activeMoment.explanation}</p>
                  )}

                  {activeRetryMoment?.id === activeMoment.id ? (
                    <div className="space-y-2 rounded-xl bg-cyan-500/10 p-2.5">
                      <div className="flex items-center justify-between text-[11px] font-bold text-cyan-200">
                        <span>
                          <Sparkles className="mr-1 inline h-3.5 w-3.5" />
                          Retry Mode: Play the best move for{" "}
                          {activeMoment.color === "w" ? "White" : "Black"} on the board!
                        </span>
                        <button
                          type="button"
                          onClick={() => onStartRetry(null)}
                          className="inline-flex items-center gap-1 rounded bg-white/10 px-2 py-0.5 text-[10px] text-white"
                        >
                          <RotateCcw className="h-3 w-3" /> Exit Retry
                        </button>
                      </div>
                      {retryFeedback && (
                        <div
                          className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold ${
                            retryFeedback.correct
                              ? "bg-emerald-500/20 text-emerald-200"
                              : "bg-rose-500/20 text-rose-200"
                          }`}
                        >
                          {retryFeedback.message}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onNavigateToPly(Math.max(0, activeMoment.ply - 1));
                          onStartRetry(activeMoment);
                        }}
                        className="inline-flex items-center gap-1 rounded-xl bg-cyan-400 px-3 py-1.5 text-[11px] font-black text-slate-950 hover:bg-cyan-300"
                      >
                        <Play className="h-3 w-3" /> Retry From Here
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigateToPly(activeMoment.ply)}
                        className="rounded-xl bg-white/10 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-white/20"
                      >
                        View Played Move
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        <div className="space-y-2">
          {activeTrainingId && activeRetryMoment && (
            <div className="space-y-2 rounded-xl bg-cyan-500/10 p-2.5">
              <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-cyan-200">
                <span>
                  <Sparkles className="mr-1 inline h-3.5 w-3.5" />
                  Practice: play the best move for {activeRetryMoment.color === "w" ? "White" : "Black"} on the board!
                </span>
                <button
                  type="button"
                  onClick={() => onStartRetry(null)}
                  className="inline-flex shrink-0 items-center gap-1 rounded bg-white/10 px-2 py-0.5 text-[10px] text-white"
                >
                  <RotateCcw className="h-3 w-3" /> Exit Practice
                </button>
              </div>
              {retryFeedback && (
                <div
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold ${
                    retryFeedback.correct ? "bg-emerald-500/20 text-emerald-200" : "bg-rose-500/20 text-rose-200"
                  }`}
                >
                  {retryFeedback.message}
                </div>
              )}
            </div>
          )}
          {trainingItems.length === 0 ? (
            <p className="text-[11px] text-slate-400">
              No saved mistakes yet. Save any blunder or missed tactic from Key Moments to build your personal training deck.
            </p>
          ) : (
            <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
              {trainingItems.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-white/5 px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className={`rounded px-1.5 py-0.5 text-[9px] font-black ${CATEGORY_BADGE[item.category].cls}`}>
                        {CATEGORY_BADGE[item.category].label}
                      </span>
                      <span className="truncate font-bold text-white">
                        Played {item.playedSan}
                        {activeTrainingId === item.id && !retryFeedback?.correct ? "" : ` → Best ${item.bestMoveSan}`}
                      </span>
                    </div>
                    {activeTrainingId !== item.id && (
                      <div className="truncate text-[10px] text-slate-400">{item.explanation}</div>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onLoadTrainingItem(item)}
                      className="rounded-lg bg-amber-400 px-2.5 py-1 text-[10px] font-black text-slate-950"
                    >
                      Practice
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (activeTrainingId === item.id) onStartRetry(null);
                        setTrainingItems(removeTrainingMistake(item.id));
                      }}
                      className="rounded-lg bg-white/10 p-1.5 text-slate-300 hover:text-rose-300"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
