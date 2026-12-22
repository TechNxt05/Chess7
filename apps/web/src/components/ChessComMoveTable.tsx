"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
} from "lucide-react";
import { CLASSIFICATION_META, type AnalyzedMove } from "@/lib/chessAnalysis";

export interface MoveTableEntry {
  ply: number;
  moveNumber: number;
  color: "w" | "b";
  san: string;
  fenAfter: string;
  timeSpentMs?: number;
}

interface ChessComMoveTableProps {
  moves: MoveTableEntry[];
  activePly: number;
  onSelectPly: (ply: number) => void;
  openingName?: string | null;
  analyzedMoves?: Record<number, AnalyzedMove>;
  isLiveGame?: boolean;
  maxHeightClass?: string;
}

const WHITE_FIGURINES: Record<string, string> = {
  K: "♔",
  Q: "♕",
  R: "♖",
  B: "♗",
  N: "♘",
};

const BLACK_FIGURINES: Record<string, string> = {
  K: "♚",
  Q: "♛",
  R: "♜",
  B: "♝",
  N: "♞",
};

export function toFigurineSan(san: string, color: "w" | "b"): { icon: string | null; rest: string } {
  const first = san[0];
  if (first && (first === "K" || first === "Q" || first === "R" || first === "B" || first === "N")) {
    const map = color === "w" ? WHITE_FIGURINES : BLACK_FIGURINES;
    return { icon: map[first] ?? null, rest: san.slice(1) };
  }
  return { icon: null, rest: san };
}

export function formatThinkTime(ms?: number): string {
  if (typeof ms !== "number" || ms <= 0) return "";
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const mins = Math.floor(ms / 60_000);
  const secs = Math.floor((ms % 60_000) / 1000);
  return `${mins}m ${secs}s`;
}

export function ChessComMoveTable({
  moves,
  activePly,
  onSelectPly,
  openingName,
  analyzedMoves,
  isLiveGame = false,
  maxHeightClass = "max-h-56",
}: ChessComMoveTableProps) {
  const [autoPlaying, setAutoPlaying] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const pairs = useMemo(() => {
    const rows: Array<{
      moveNumber: number;
      white?: MoveTableEntry;
      black?: MoveTableEntry;
    }> = [];
    for (const m of moves) {
      const last = rows[rows.length - 1];
      if (m.color === "w" || !last || last.black) {
        rows.push({
          moveNumber: m.moveNumber,
          white: m.color === "w" ? m : undefined,
          black: m.color === "b" ? m : undefined,
        });
      } else {
        last.black = m;
      }
    }
    return rows;
  }, [moves]);

  const maxThinkMs = useMemo(() => {
    let max = 1000;
    for (const m of moves) {
      if (typeof m.timeSpentMs === "number" && m.timeSpentMs > max) {
        max = m.timeSpentMs;
      }
    }
    return max;
  }, [moves]);

  const hasAnyTimestamps = useMemo(
    () => moves.some((m) => typeof m.timeSpentMs === "number" && m.timeSpentMs > 0),
    [moves]
  );

  useEffect(() => {
    if (!autoPlaying) return;
    if (activePly >= moves.length) {
      setAutoPlaying(false);
      return;
    }
    const timer = setTimeout(() => {
      onSelectPly(activePly + 1);
    }, 850);
    return () => clearTimeout(timer);
  }, [autoPlaying, activePly, moves.length, onSelectPly]);

  useEffect(() => {
    if (!scrollRef.current) return;
    const activeEl = scrollRef.current.querySelector("[data-active-move='true']");
    if (activeEl && typeof activeEl.scrollIntoView === "function") {
      activeEl.scrollIntoView({ block: "nearest" });
    }
  }, [activePly]);

  const renderMoveCell = (m?: MoveTableEntry) => {
    if (!m) return <div className="h-6" />;
    const isSelected = activePly === m.ply;
    const fig = toFigurineSan(m.san, m.color);
    const am = analyzedMoves?.[m.ply];
    const meta = am ? CLASSIFICATION_META[am.classification] : null;

    return (
      <button
        type="button"
        data-active-move={isSelected ? "true" : undefined}
        onClick={() => {
          setAutoPlaying(false);
          onSelectPly(m.ply);
        }}
        className={`inline-flex w-fit items-center gap-1 rounded px-1.5 py-0.5 text-left text-xs font-bold transition ${
          isSelected
            ? "bg-amber-400 text-slate-950 shadow-sm"
            : "text-slate-100 hover:bg-white/10"
        }`}
      >
        {fig.icon && <span className="text-[13px] leading-none">{fig.icon}</span>}
        <span>{fig.rest}</span>
        {meta && (
          <span className={`rounded px-1 text-[9px] font-black ${meta.badgeClass}`}>
            {meta.symbol}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-slate-950/75">
      {openingName && (
        <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-white/[0.03] px-3 py-2 text-xs">
          <span className="truncate font-bold text-slate-200">{openingName}</span>
          <BookOpen className="h-3.5 w-3.5 shrink-0 text-amber-300" />
        </div>
      )}

      {isLiveGame && activePly < moves.length && (
        <div className="flex items-center justify-between bg-amber-400/15 px-3 py-1.5 text-[11px] font-bold text-amber-200">
          <span>
            Reviewing move {activePly} of {moves.length}
          </span>
          <button
            type="button"
            onClick={() => {
              setAutoPlaying(false);
              onSelectPly(moves.length);
            }}
            className="rounded bg-amber-400 px-2 py-0.5 text-[10px] font-black text-slate-950"
          >
            Back to Live →
          </button>
        </div>
      )}

      <div ref={scrollRef} className={`${maxHeightClass} overflow-y-auto`}>
        {pairs.length === 0 ? (
          <div className="px-3 py-5 text-center text-xs text-slate-500">
            No moves played yet.
          </div>
        ) : (
          <div className="divide-y divide-white/[0.04]">
            {pairs.map((row, idx) => {
              const wTime = formatThinkTime(row.white?.timeSpentMs);
              const bTime = formatThinkTime(row.black?.timeSpentMs);
              const wPct = row.white?.timeSpentMs
                ? Math.max(8, Math.round((row.white.timeSpentMs / maxThinkMs) * 100))
                : 0;
              const bPct = row.black?.timeSpentMs
                ? Math.max(8, Math.round((row.black.timeSpentMs / maxThinkMs) * 100))
                : 0;

              return (
                <div
                  key={`${row.moveNumber}-${idx}`}
                  className={`grid grid-cols-[34px_1fr_1fr_auto] items-center gap-1 px-2.5 py-1 text-xs ${
                    idx % 2 === 1 ? "bg-white/[0.025]" : ""
                  }`}
                >
                  <span className="font-mono text-[11px] font-bold text-slate-500">
                    {row.moveNumber}.
                  </span>
                  <div className="min-w-0">{renderMoveCell(row.white)}</div>
                  <div className="min-w-0">{renderMoveCell(row.black)}</div>
                  {hasAnyTimestamps && (
                    <div className="flex w-16 flex-col items-end gap-0.5 font-mono text-[10px] text-slate-400">
                      <div className="flex items-center gap-1">
                        {wPct > 0 && (
                          <span
                            className="inline-block h-1.5 rounded-sm bg-slate-200/80"
                            style={{ width: `${Math.max(4, Math.round(wPct * 0.24))}px` }}
                          />
                        )}
                        <span>{wTime || "—"}</span>
                      </div>
                      {row.black && (
                        <div className="flex items-center gap-1">
                          {bPct > 0 && (
                            <span
                              className="inline-block h-1.5 rounded-sm bg-slate-500"
                              style={{ width: `${Math.max(4, Math.round(bPct * 0.24))}px` }}
                            />
                          )}
                          <span>{bTime || "—"}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Chess.com-style VCR navigation bar */}
      <div className="grid grid-cols-5 gap-1 border-t border-white/10 bg-white/[0.03] p-1.5">
        <button
          type="button"
          title="First move"
          disabled={activePly <= 0}
          onClick={() => {
            setAutoPlaying(false);
            onSelectPly(0);
          }}
          className="flex items-center justify-center rounded-lg bg-white/5 py-1.5 text-slate-200 hover:bg-white/15 disabled:opacity-35"
        >
          <ChevronFirst className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Previous move"
          disabled={activePly <= 0}
          onClick={() => {
            setAutoPlaying(false);
            onSelectPly(Math.max(0, activePly - 1));
          }}
          className="flex items-center justify-center rounded-lg bg-white/5 py-1.5 text-slate-200 hover:bg-white/15 disabled:opacity-35"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          title={autoPlaying ? "Pause replay" : "Play replay"}
          disabled={moves.length === 0}
          onClick={() => {
            if (!autoPlaying && activePly >= moves.length) {
              onSelectPly(0);
            }
            setAutoPlaying((p) => !p);
          }}
          className="flex items-center justify-center rounded-lg bg-white/10 py-1.5 text-amber-300 hover:bg-white/20 disabled:opacity-35"
        >
          {autoPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
        </button>
        <button
          type="button"
          title="Next move"
          disabled={activePly >= moves.length}
          onClick={() => {
            setAutoPlaying(false);
            onSelectPly(Math.min(moves.length, activePly + 1));
          }}
          className="flex items-center justify-center rounded-lg bg-white/5 py-1.5 text-slate-200 hover:bg-white/15 disabled:opacity-35"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Latest move"
          disabled={activePly >= moves.length}
          onClick={() => {
            setAutoPlaying(false);
            onSelectPly(moves.length);
          }}
          className="flex items-center justify-center rounded-lg bg-white/5 py-1.5 text-slate-200 hover:bg-white/15 disabled:opacity-35"
        >
          <ChevronLast className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
